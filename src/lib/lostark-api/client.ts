import { httpFailure, type Endpoint, type LookupCode } from "./diagnostics.ts";
import type { CharacterApiResponse, LostArkArmoryResponse } from "../../types/lostark-api.ts";
import { fetchCharacterFromOperator, OperatorApiError } from "./operator-client.ts";

const BASE_URL = "https://developer-lostark.game.onstove.com";

export class LostArkApiError extends Error {
  public readonly status: number;
  readonly stage:Endpoint;
  readonly code:LookupCode;
  constructor(status:number,stage:Endpoint="armory",code:LookupCode=httpFailure(status)) {
    super(`Lost Ark API returned ${status}`);
    this.name = "LostArkApiError";
    this.status = status; this.stage=stage; this.code=code;
  }
}

function normalizeApiKey(apiKey: string) {
  return apiKey.trim().replace(/^bearer\s+/i, "");
}

async function request<T>(path: string, apiKey: string): Promise<T> {
  const stage=path.split("/").length===4?"armory":path.endsWith("/arkpassive")?"arkpassive":"arkgrid";
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: { Accept: "application/json", Authorization: `bearer ${normalizeApiKey(apiKey)}` },
    cache: "no-store",
  }).catch(()=>{throw new LostArkApiError(0,stage,"NETWORK");});
  if (!response.ok) throw new LostArkApiError(response.status,stage);
  if(stage==="armory" && response.status===204)throw new LostArkApiError(204,stage,"EMPTY_RESULT");
  const body=await response.json().catch((error:unknown)=>{
    throw new LostArkApiError(response.status,stage,error instanceof SyntaxError?"BAD_JSON":"NETWORK");
  });
  if(stage==="armory"){
    if(body===null)throw new LostArkApiError(response.status,stage,"EMPTY_RESULT");
    if(typeof body!=="object"||Array.isArray(body))throw new LostArkApiError(response.status,stage,"INVALID_DATA");
    const name=body.ArmoryProfile?.CharacterName;
    if(typeof name!=="string"||!name.trim())throw new LostArkApiError(response.status,stage,"PROFILE_MISSING");
  }
  return body as T;
}

async function optionalRequest<T>(path: string, apiKey: string, fallback: T): Promise<T> {
  try {
    return await request<T>(path, apiKey);
  } catch (error) {
    if (error instanceof LostArkApiError && [404, 500, 503].includes(error.status)) return fallback;
    throw error;
  }
}

export async function fetchCharacterWithApiKey(characterName: string, apiKey: string): Promise<CharacterApiResponse> {
  const encodedName = encodeURIComponent(characterName);
  const armory = await request<LostArkArmoryResponse>(`/armories/characters/${encodedName}`, apiKey);
  const [arkPassive, arkGrid] = await Promise.all([
    optionalRequest(`/armories/characters/${encodedName}/arkpassive`, apiKey, armory.ArkPassive),
    optionalRequest(`/armories/characters/${encodedName}/arkgrid`, apiKey, armory.ArkGrid),
  ]);
  return {
    apiVersion: 11,
    profile: armory.ArmoryProfile ?? undefined,
    equipment: armory.ArmoryEquipment ?? undefined,
    engravings: armory.ArmoryEngraving ?? undefined,
    skills: armory.ArmorySkills ?? undefined,
    avatars: armory.ArmoryAvatars,
    arkPassive: arkPassive ?? armory.ArkPassive,
    arkGrid: arkGrid ?? armory.ArkGrid,
  };
}

export const OPERATOR_API_BASE_URL =
  process.env.NEXT_PUBLIC_OPERATOR_API_BASE_URL?.trim() ?? "";

export const OPERATOR_API_ENABLED =
  process.env.NEXT_PUBLIC_OPERATOR_API_ENABLED === "true" &&
  OPERATOR_API_BASE_URL.length > 0;

export async function fetchCharacter(characterName: string, apiKey?: string): Promise<CharacterApiResponse> {
  if (apiKey?.trim()) return fetchCharacterWithApiKey(characterName, apiKey);
  if (!OPERATOR_API_ENABLED) {
    throw new OperatorApiError("OPERATOR_DISABLED");
  }
  return fetchCharacterFromOperator(characterName, OPERATOR_API_BASE_URL);
}
