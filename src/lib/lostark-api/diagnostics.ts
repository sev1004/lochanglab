// Only fixed categories and HTTP status numbers leave the search path.
export const lookupStages = {
  armory: "전투정보실", arkpassive: "아크 패시브", arkgrid: "아크그리드",
  gateway: "조회 서버", coordinator: "공유 캐시", budget: "호출 제한",
  client: "브라우저 연결", mapping: "데이터 변환", profile: "캐릭터 검증",
  apply: "세팅 적용", support: "서포터 확인", config: "API 설정",
} as const;
export type Stage = keyof typeof lookupStages;
export type Endpoint = "armory"|"arkpassive"|"arkgrid";
export type LookupDetail = {via:"operator"|"personal"; stage:Stage; http:number; upstream:number};
export type SearchRecord = LookupDetail & {day:string; minute:string; action:string; n:number};

export function isStage(input:unknown): input is Stage {
  return typeof input==="string" && Object.hasOwn(lookupStages,input);
}
export function isStatus(input:unknown): input is number {
  return typeof input==="number" && Number.isInteger(input) && (input===0 || (input>=100 && input<=599));
}
export function validLookupDetail(v:unknown):v is LookupDetail {
  if(!v || typeof v!=="object" || Object.keys(v).length!==4)return false;
  const d=v as LookupDetail;
  return (d.via==="operator"||d.via==="personal") && isStage(d.stage) && isStatus(d.http) && isStatus(d.upstream);
}

export const failureLabels = {
  INVALID_NAME:"이름 형식 오류", CHARACTER_NOT_FOUND:"캐릭터 없음", EMPTY_RESULT:"조회 결과 없음",
  PROFILE_MISSING:"캐릭터 정보 누락", INVALID_DATA:"데이터 형식 오류", BAD_JSON:"응답 해석 실패",
  OPERATOR_AUTH_UNAVAILABLE:"API 설정·인증", OPERATOR_DISABLED:"API 설정·인증",
  RATE_LIMITED:"요청 제한", OPERATOR_TIMEOUT:"시간 초과", UPSTREAM_ERROR:"로아 API 서버 오류",
  UPSTREAM_REJECTED:"로아 API 요청 거절", UPSTREAM_NETWORK:"로아 API 통신 오류",
  NETWORK:"브라우저 통신 오류", OPERATOR_UNAVAILABLE:"조회 서버 오류",
  MAPPING:"데이터 변환 실패", PROFILE_MISMATCH:"캐릭터 정보 불일치", APPLY:"세팅 적용 실패",
  NOT_SUPPORT:"서포터 아님", UNKNOWN:"기타 오류",
} as const;
export type LookupCode = keyof typeof failureLabels;
export function httpFailure(status:number):LookupCode {
  if(status===404)return "CHARACTER_NOT_FOUND";
  if(status===401||status===403)return "OPERATOR_AUTH_UNAVAILABLE";
  if(status===429)return "RATE_LIMITED";
  if(status===408||status===504)return "OPERATOR_TIMEOUT";
  return status>=500?"UPSTREAM_ERROR":"UPSTREAM_REJECTED";
}

export function lookupDiagnostic(error:unknown,personal=false,stage:Stage="client"){
  const e=(error??{}) as {code?:unknown;stage?:unknown;status?:unknown;upstream?:unknown};
  const actualStage=isStage(e.stage)?e.stage:stage;
  const status=isStatus(e.status)?e.status:0;
  const detail:LookupDetail={via:personal?"personal":"operator",stage:actualStage,http:personal?0:status,
    upstream:isStatus(e.upstream)?e.upstream:personal?status:0};
  const code:LookupCode=typeof e.code==="string" && Object.hasOwn(failureLabels,e.code)?e.code as LookupCode
    :status?httpFailure(status)
    :actualStage==="mapping"?"MAPPING":actualStage==="apply"?"APPLY"
    :actualStage==="profile"?"PROFILE_MISMATCH"
    :error instanceof SyntaxError?"BAD_JSON":error instanceof TypeError?"NETWORK":"UNKNOWN";
  return {code,detail};
}
