import { clearLegacySettings, SIMULATOR_PREFIX } from "./simulator-storage.ts";
import type { CharacterProfile } from "@/domain/character/character-mapper";

const DATABASE_NAME = "glavier-dps-simulator";
const DATABASE_VERSION = 2;
const CHARACTER_STORE = "characters";
const LATEST_KEY = SIMULATOR_PREFIX + "latest-character";

// Read the old origin without opening an upgrade transaction on legacy profiles.
type TransferItem = {id:string};
const transferable = (item:TransferItem) => /^(?:v16|draft|plans):.+/.test(item?.id);
export function existingProfiles():Promise<TransferItem[]> {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open(DATABASE_NAME);
    open.onupgradeneeded=()=>{open.transaction?.abort();resolve([]);};
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      try {
        if(db.version!==DATABASE_VERSION || !db.objectStoreNames.contains(CHARACTER_STORE))return resolve([]);
        const read=db.transaction(CHARACTER_STORE).objectStore(CHARACTER_STORE).getAll();
        read.onsuccess=()=>resolve(read.result.filter(transferable));
        read.onerror=()=>reject(read.error);
      } finally {db.close();}
    };
  });
}

export async function importMissingProfiles(items:TransferItem[]) {
  if(!items.length)return 0;
  const db=await openDatabase();
  try {
    return await new Promise<number>((resolve,reject)=>{
      const tx=db.transaction(CHARACTER_STORE,"readwrite");
      const store=tx.objectStore(CHARACTER_STORE);
      let count=0;
      for(const item of items.filter(transferable)){
        const lookup=store.getKey(item.id);
        lookup.onsuccess=()=>{
          if(lookup.result===undefined){store.add(item);count++;}
        };
      }
      tx.oncomplete=()=>resolve(count);
      tx.onabort=()=>reject(tx.error);
    });
  } finally {db.close();}
}

export type StoredCharacter = {
  id: string;
  source: CharacterProfile;
  savedAt: string;
  schemaVersion: 16;
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = (event) => {
      const database = request.result;
      // Version 1 mixed legacy characters, early Part Two profiles and drafts.
      if (event.oldVersion === 1 && database.objectStoreNames.contains(CHARACTER_STORE)) {
        database.deleteObjectStore(CHARACTER_STORE);
      }
      if (!database.objectStoreNames.contains(CHARACTER_STORE)) {
        database.createObjectStore(CHARACTER_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(request.error ?? new Error("브라우저 저장소를 열 수 없습니다."));
  });
}

function characterId(name: string) {
  return name.trim().toLocaleLowerCase("ko-KR");
}

async function saveCharacter(profile: CharacterProfile, main: boolean): Promise<StoredCharacter> {
  const database = await openDatabase();
  const stored: StoredCharacter = {
    id: "v16:" + characterId(profile.name),
    source: structuredClone(profile),
    savedAt: new Date().toISOString(),
    schemaVersion: 16,
  };
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(CHARACTER_STORE, "readwrite");
      transaction.objectStore(CHARACTER_STORE).put(stored);
      if (main) transaction.objectStore(CHARACTER_STORE).delete("draft:" + characterId(profile.name));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("캐릭터 정보를 저장하지 못했습니다."));
      transaction.onabort = () => reject(transaction.error ?? new Error("캐릭터 정보 저장이 취소되었습니다."));
    });
  } finally { database.close(); }
  return stored;
}

export async function loadLatestCharacter() {
  return loadCharacter();
}

async function loadCharacter(name?: string): Promise<StoredCharacter | null> {
  clearLegacySettings(localStorage);
  // Upgrade even without a recent character, since drafts may still exist.
  const database = await openDatabase();
  try {
    const id = name ? "v16:" + characterId(name) : localStorage.getItem(LATEST_KEY);
    if (!id?.startsWith("v16:")) return null;
    const stored = await new Promise<StoredCharacter | undefined>((resolve, reject) => {
      const request = database.transaction(CHARACTER_STORE, "readonly").objectStore(CHARACTER_STORE).get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("저장된 캐릭터를 읽지 못했습니다."));
    });
    return stored?.schemaVersion === 16 && stored.source?.partTwo &&
      "v16:" + characterId(stored.source.name) === id ? stored : null;
  } finally {
    database.close();
  }
}

type Lookup = { profile: CharacterProfile; cached: boolean; savedAt: string; persistent: boolean };
const pending = new Map<string, Promise<Lookup>>();
const volatile = new Map<string, Lookup>();

// Support lookups share the character snapshot, never the active dealer or draft.
export async function lookupCharacter(
  name: string,
  request: () => Promise<CharacterProfile>,
  { refresh = false, main = true } = {},
): Promise<Lookup> {
  const key = characterId(name);
  if (!key) throw new Error("캐릭터명을 입력해주세요.");
  async function resolve(): Promise<Lookup> {
    if (!refresh) {
      const fallback = volatile.get(key);
      if (fallback) return {...fallback, cached:true};
      const saved = await loadCharacter(key).catch(() => null);
      if (saved) return {profile:saved.source, savedAt:saved.savedAt, cached:true, persistent:true};
    }
    const profile = structuredClone(await request());
    if (!profile.partTwo || characterId(profile.name) !== key)
      throw new Error("요청한 캐릭터의 2부 정보를 확인할 수 없습니다.");
    try {
      const saved = await saveCharacter(profile, main);
      volatile.delete(key);
      return {profile, savedAt:saved.savedAt, cached:false, persistent:true};
    } catch {
      const fallback = {profile, savedAt:new Date().toISOString(), cached:false, persistent:false};
      volatile.set(key, fallback);
      return fallback;
    }
  }
  let job = pending.get(key);
  if (!job) {
    job = resolve().finally(() => pending.delete(key));
    pending.set(key, job);
  }
  const result = await job;
  let persistent = result.persistent;
  if (main && persistent) {
    try { localStorage.setItem(LATEST_KEY, "v16:" + key); }
    catch { persistent = false; }
  }
  return {...result, persistent, profile: structuredClone(result.profile)};
}

export async function writeDraft<T>(name:string,current:T,baseline:T,referenceId = "") {
  const db=await openDatabase();
  const transaction=db.transaction(CHARACTER_STORE,"readwrite");
  transaction.objectStore(CHARACTER_STORE).put({id:"draft:"+characterId(name),current,baseline,referenceId});
  db.close();
  return new Promise<void>((resolve,reject)=>{
    transaction.oncomplete=()=>resolve();
    transaction.onabort=()=>reject(transaction.error);
  });
}
export async function readDraft<T>(name:string) {
  const db=await openDatabase();
  const request=db.transaction(CHARACTER_STORE).objectStore(CHARACTER_STORE).get("draft:"+characterId(name));
  db.close();
  return new Promise<{current:T;baseline:T;referenceId?:string}|undefined>((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}

// Full API snapshots can exceed localStorage with only a few alternatives.
export async function readAlternatives<T>(name: string): Promise<T[] | undefined> {
  const db = await openDatabase();
  try {
    const request = db.transaction(CHARACTER_STORE).objectStore(CHARACTER_STORE)
      .get("plans:" + characterId(name));
    return await new Promise<T[] | undefined>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result?.items);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function writeAlternatives<T>(name: string, items: T[]) {
  const db = await openDatabase();
  try {
    const tx = db.transaction(CHARACTER_STORE, "readwrite");
    tx.objectStore(CHARACTER_STORE).put({ id: "plans:" + characterId(name), items });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
