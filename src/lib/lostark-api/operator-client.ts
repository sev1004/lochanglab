import type { CharacterApiResponse } from "../../types/lostark-api.ts";

import {failureLabels,isStage,isStatus,type LookupCode,type Stage} from "./diagnostics.ts";
export type OperatorErrorCode=LookupCode;

export class OperatorApiError extends Error {
  public readonly code: OperatorErrorCode;
  public readonly retryAfterSeconds?: number;
  readonly stage:Stage;
  readonly status:number;
  readonly upstream:number;
  constructor(
    code: OperatorErrorCode,
    retryAfterSeconds?: number, stage:Stage="gateway", status=0, upstream=0,
  ) {
    super(code);
    this.name = "OperatorApiError";
    this.code = code;
    this.stage=stage;
    this.status=status;
    this.upstream=upstream;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

type OperatorEnvelope = {
  data?: CharacterApiResponse;
  error?: { code?: string; message?: string; retryAfterSeconds?: number; stage?:Stage; upstream?:number };
};

function normalizeName(name: string) {
  return name.trim().normalize("NFC");
}

export async function fetchCharacterFromOperator(
  characterName: string,
  baseUrl: string,
  signal?: AbortSignal,
): Promise<CharacterApiResponse> {
  const normalizedName = normalizeName(characterName);
  if (!normalizedName) throw new OperatorApiError("CHARACTER_NOT_FOUND");

  let response: Response;
  try {
    response = await fetch(
      `${baseUrl.replace(/\/$/, "")}/v1/characters?name=${encodeURIComponent(normalizedName)}`,
      { headers: { Accept: "application/json" }, signal },
    );
  } catch {
    throw new OperatorApiError("NETWORK",undefined,"client");
  }

  let body: OperatorEnvelope = {};
  try {
    body = (await response.json()) as OperatorEnvelope;
  } catch {
    throw new OperatorApiError(response.status===429?"RATE_LIMITED":"BAD_JSON",undefined,"gateway",response.status);
  }
  if (!response.ok || !body?.data) {
    const e=body?.error;
    const code=e?.code && Object.hasOwn(failureLabels,e.code)?e.code as LookupCode:
      response.status===429?"RATE_LIMITED":response.ok?"INVALID_DATA":"OPERATOR_UNAVAILABLE";
    throw new OperatorApiError(code,e?.retryAfterSeconds,isStage(e?.stage)?e.stage:"gateway",
      response.status,isStatus(e?.upstream)?e.upstream:0);
  }
  return body.data;
}
