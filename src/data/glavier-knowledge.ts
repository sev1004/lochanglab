import { pinnacleSuggestions, presetTradeoffs } from "./pinnacle-suggestions.ts";

const board = "https://www.inven.co.kr/board/lostark/5434/";
type Entry = {
  title:string; tags:string; note:string; kind:"계산 규칙"|"게임 툴팁"|"유저 경험"|"공식 공지";
  url?:string; style?:"절정"|"절제";
};
function post(id:number,title:string,tags:string,note:string):Entry {
  return {kind:"유저 경험",url:board+id,title,tags,note,style:title.includes("절제")?"절제":"절정"};
}

// Review notes only. Community opinions never supply multipliers to the damage engine.
export const knowledgeVersion = "2026-12-28";
export const knowledge:Entry[] = [
  {kind:"공식 공지",title:"2부 전투 개편",url:"https://lostark.game.onstove.com/News/Notice/Views/13623",
    tags:"2부 백어택 백치적 초각성 도약",note:"백어택 기본 피해 보너스 5%는 적용하고 예전 백 치적 10%p는 더하지 않는다. 초각성 스킬 개편 피해와 구 도약을 중복 적용하지 않는다."},
  {kind:"계산 규칙",title:"보스 기준과 측정 범위",tags:"실측 보스 트리시온 오차 계수",
    note:"보스 방어 배율 0.46은 트리시온 단타 표본에 부합하는 계산기 설정이다. 실전 적중률과 버프 유효율은 입력값이다. 극대화는 타격별로 발생할 수 있어 다단 합계를 단타처럼 판별하지 않는다."},
  {kind:"계산 규칙",title:"전투 특성 배분",tags:"특성 신속 공이속 속도 답답 기량 특화 치명 특치 특신",
    note:"1P는 해당 특성 100, 한 항목 상한 16P. 특화는 집중 스킬 피해, 신속은 공이속과 재사용 대기시간, 치명은 치적, 기량은 적에게 주는 피해에 관여한다. 환산은 툴팁과 관측 범위 기반이다. 222 신속 감소 후보는 변경 후 공속과 이속 모두 136% 이상만 허용한다."},
  {kind:"게임 툴팁",title:"적룡포와 적룡필살 트포",tags:"적룡포 적룡필살 적필 약점 파창 치적 확치 관통 내지르기",
    note:"적룡포 파괴하는 창은 확정 치명타, 원래 치적 1%당 피해 0.6%, 치피 +60%p. 약점 포착은 네임드 이상 피해 +96%. 적룡필살 관통 필살은 확정 치명과 같은 치적 환산, 피해 +20%. 내지르기는 피해 +75%로 관통과 양립하지 않는다."},
  {kind:"게임 툴팁",title:"절정 버프와 연가심공",tags:"절정 집중 난무 연가심공 전환난무 스탠스",
    note:"절정 유지 기준 공이속 증가와 치명타 피해 증가를 두 스탠스에 반영한다. 강력한 찌르기와 전환난무의 6%들을 독립 곱으로 처리한다. 연가심공은 게이지 1칸을 소비해 다음 스킬 피해를 75% 올리며 전환 전 재사용할 수 없다."},
  {kind:"게임 툴팁",title:"각인과 아드레날린",tags:"아드 아드레날린 예둔 예리한 치적 각인 중첩",
    note:"아드레날린은 최대 6중첩에서 치적 보너스가 열린다. 유물 4단계 치적 20%, 슬롯 강화는 중첩당 공격력에 붙는다. 예리한 둔기 피해 감소 페널티는 설정된 확률로 기대값에 반영한다. 파창 등 확치 스킬도 치적 환산을 따진다."},
  {kind:"계산 규칙",title:"돌격대장과 질량 증가",tags:"신속 속도 이속 공속 질증 질량 돌대 돌격대장",
    note:"돌격대장은 이동속도 증가분에 각인 단계와 슬롯에 따른 전환율을 적용한다. 질량 증가의 공속 감소와 구분한다. 공속만 오르면 돌대가 직접 강해지지 않는다."},
  {kind:"계산 규칙",title:"보유 장비와 성장",tags:"장비 연마 재련 위상 마력 주입 아바타 극대화 숙련도",
    note:"등급과 연마에 따라 아이템 레벨이 달라진다. 재련과 마력 주입은 슬롯 효과다. 장비 연마 극대화와 장신구 숙련도는 각각 3·5줄. 최고 옵션 일괄은 사용자가 정한 조합이며 모든 세팅의 최적해를 보장하지 않는다."},
  {kind:"계산 규칙",title:"사이클과 보석",tags:"보석 가속 쿨타임 시전 사이클 횟수 CPM",
    note:"연격 CPM은 1분당 반복 횟수다. 맹룡열파 베기 트포의 모션 차이를 사용 횟수 증가로 간주하지 않는다. 적룡필살과 맹룡난무에는 보석을 장착할 수 없다. 보석 변경은 보석 효율 화면에서 따로 비교한다."},
  {kind:"계산 규칙",title:"코어 조건",tags:"기운 운명 적기 113 122 맹룡 회도 우베 정베",
    note:"적룡의 기운은 운명 발동 뒤 대상 스킬 한 번에만 추가 피해와 강제 백어택을 적용한다. 맹룡 회도 14P의 추가 피해 30%는 우회 베기에만 적용한다. 횟수 방식의 운명 발동 시점은 추정이다."},
  {kind:"계산 규칙",title:"서포터 연결",tags:"바드 공증 서폿 서포터 도화가 버프 낙인",
    note:"한 파티에 서포터 한 명을 연결하며, 공증은 가장 강한 한 종류만 쓴다. 켜진 효과의 유효율로 가중한다. 연계 버프 실전 유지율은 사용자별로 다르다."},
  ...Object.entries(presetTradeoffs).map(([code,lines])=>({
    kind:"계산 규칙" as const,title:"절정 "+code+" 프리셋",tags:code+" "+(code==="222"?"연격":code==="333"?"창식":"적기"),note:[...lines,pinnacleSuggestions[code].skills,pinnacleSuggestions[code].tripods,pinnacleSuggestions[code].gems].join(" "),
  })),
  {kind:"계산 규칙",style:"절정",title:"절정 연격의 철량추와 4난무 비교",tags:"철량추 4난무 사난무 연격 난무 회선창",
    note:"계산기의 연격 세부 프리셋 두 가지는 서로 별개다. 철량추형은 철량추 10 이상이면 철량추+청룡진 / 철량추+보조로 매 난무마다 철량추를 쓴다. 보조는 10 이상 반월섬·맹룡열파·선풍참혼·회선창 순이다. 4난무형은 철량추를 쓰지 않고 반월섬+청룡진 / 맹룡열파+회선창으로 교대한다. 회선창 7 이상, 나머지 셋 10 이상이다."},
  post(131404,"절제 아덴 수급표의 조건","절제 아덴 게이지 수급 특화","특화 0에 절제의 타격 게이지 증가가 들어간 표다. 절정의 무보정 수급량으로 바로 사용하지 않는다. 절정은 사이클당 실제 적중 횟수를 본다."),
  post(131367,"절제 신속과 기량의 선택","절제 신속 기량 쿨감 특성 피아노","허수에서 효율이 좋은 신속 배분도 실제 쿨 활용률이 낮으면 기량 쪽으로 옮겨 비교하자는 제안이다. 고정 사이클과 피아노 운용을 구분한다."),
  post(131395,"절제 선연열 비교 조건","절제 선연열 가속 질량 질증 보석","선연열 예시에서는 가속 보석의 쿨감과 시전 속도, 질량 증가에 따른 모션 차이를 함께 살폈다. 다른 사이클에 그대로 일반화하지 않는다."),
  post(131386,"철량추와 회선창을 섞은 연격 사례","철량추 회선창 연격 적필 선풍","철량추와 선풍참혼 또는 청룡진을 쓰다가 적룡필살이 곧 돌아올 때 회선창으로 순서를 조정한 사례다. 자동 프리셋과 별도인 개인 운용이다."),
  post(125259,"절정 222 연격 가이드 · 12/27","절정 222 연격 반월 특치","반월섬 중심 세팅의 높은 숙련 요구를 설명한다. 작성자가 이관 이후 일부 내용의 불확실성을 밝혔다."),
  post(131360,"철량추 10레벨 트리시온 사례","철량추 연격 화력조절 선풍","철량추에 가속 보석과 화력 조절을 채용해 청룡진·선풍참혼과 각각 묶은 사례다. 계산기 기본 짝과 다를 수 있다."),
  post(131373,"철량추 진입과 보석 분배","철량추 진입 일섬 청룡진","게이지가 빈 상태에서 일섬각·철량추·청룡진을 잇는 진입과 난무 보조 스킬의 선택을 소개한다."),
  post(131415,"선풍 없는 4난무 연격","4난무 철량추 선풍 회선창 연격","선풍 조작과 철량추 키 배치에 불편을 느낀 사용자가 회선창을 쓰는 4난무를 시험했다. 조작 선호에 따른 대안이다."),
  post(131420,"연격 치명과 아드레날린 토론","아드 각인 치명 치확 연격","치적 시너지 등 외부 조건이 바뀌면 결론도 달라진다는 의견이다. 게시글의 계산 수치 대신 현재 조건으로 재계산한다."),
  post(124573,"절제 가이드 · 12/25","절제 232 222 맹룡난무","고정 순서와 쿨이 돌아오는 스킬부터 쓰는 방식, 맹룡난무 최후의 판단 변형을 구분한다. 절정과 코어 번호만으로 혼동하지 않는다."),
  post(131412,"절제 5분 허수 비교","절제 112 232 허수","룬 삭제 후 232와 112를 각각 다른 운용으로 측정한 사례다. 개인 허수 배율은 보편적인 예상 DPS로 사용하지 않는다."),
];

export function lookupKnowledge(question:string,style:string,grid:string) {
  const text=question.replace(/\s/g,"").replaceAll("창식이","창식").replaceAll("사난무","4난무");
  const target=text.includes("절제")!==text.includes("절정") ? (text.includes("절제")?"절제":"절정") : style;
  const ranked = knowledge.map((entry,index)=>{
    const hits=entry.tags.split(" ").filter(tag=>text.includes(tag)).length +
      Number(/장단점|프리셋|내세팅/.test(text) && entry.tags.split(" ").includes(grid));
    const opposite=target==="절제"?"절정":"절제";
    const mismatch=(entry.style===opposite || entry.title.includes(opposite)) && !text.includes(opposite);
    const relevant=entry.title.includes(target) || entry.tags.split(" ").includes(grid);
    return {entry,index,score:mismatch ? 0 : hits*5 + (relevant ? 1:0) + (hits && entry.kind==="계산 규칙" ? 2:0),hits};
  }).filter(x=>x.score>0 && (x.hits || x.entry.kind!=="유저 경험"));
  return ranked.sort((a,b)=>b.score-a.score).slice(0,8);
}
