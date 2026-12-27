import { clearLegacySettings, SIMULATOR_PREFIX } from "./simulator-storage.ts";
import type { CharacterProfile } from "@/domain/character/character-mapper";

const DATABASE_NAME = "glavier-dps-simulator";
const DATABASE_VERSION = 2;
const CHARACTER_STORE = "characters";
const LATEST_KEY = SIMULATOR_PREFIX + "latest-character";

export type StoredCharacter = {
  id: string;
  source: CharacterProfile;
  loadout: CharacterProfile;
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

export async function saveCharacter(profile: CharacterProfile): Promise<StoredCharacter> {
  const database = await openDatabase();
  const stored: StoredCharacter = {
    id: "v16:" + characterId(profile.name),
    source: structuredClone(profile),
    loadout: structuredClone(profile),
    savedAt: new Date().toISOString(),
    schemaVersion: 16,
  };
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(CHARACTER_STORE, "readwrite");
    transaction.objectStore(CHARACTER_STORE).put(stored);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("캐릭터 정보를 저장하지 못했습니다."));
    transaction.onabort = () => reject(transaction.error ?? new Error("캐릭터 정보 저장이 취소되었습니다."));
  });
  database.close();
  localStorage.setItem(LATEST_KEY, stored.id);
  return stored;
}

export async function loadLatestCharacter(): Promise<StoredCharacter | null> {
  clearLegacySettings(localStorage);
  // Upgrade even without a recent character, since drafts may still exist.
  const database = await openDatabase();
  try {
    const id = localStorage.getItem(LATEST_KEY);
    if (!id?.startsWith("v16:")) return null;
    const stored = await new Promise<StoredCharacter | undefined>((resolve, reject) => {
      const request = database.transaction(CHARACTER_STORE, "readonly").objectStore(CHARACTER_STORE).get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("저장된 캐릭터를 읽지 못했습니다."));
    });
    return stored?.schemaVersion === 16 && stored.source?.partTwo ? stored : null;
  } finally {
    database.close();
  }
}

export async function writeDraft<T>(name:string,current:T,baseline:T) {
  const db=await openDatabase();
  const transaction=db.transaction(CHARACTER_STORE,"readwrite");
  transaction.objectStore(CHARACTER_STORE).put({id:"draft:"+characterId(name),current,baseline});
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
  return new Promise<{current:T;baseline:T}|undefined>((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
