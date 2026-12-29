import { focusNotes, lumeCadence, lumePair, lumeSource } from "./cycle-frames.ts";
import { guideTiming, motionScope, motionSource, frameSource, spinSource, spinScope } from "./guide-motion.ts";
import { pinnacleSuggestions, presetTradeoffs } from "./pinnacle-suggestions.ts";

const board = "https://www.inven.co.kr/board/lostark/5434/";
type Entry = {
  title:string; tags:string; note:string; kind:"계산 규칙"|"게임 툴팁"|"유저 경험"|"공식 공지";
  // 운용 질문의 구체적인 구문이 빌드명만 맞는 자료에 밀리지 않도록 한다.
  specificTopic?:boolean;
  raid?: "세르카" | "벨가르딘"; build?: "333"|"113"|"122"; evidence?:string; authorGroup?:string; url?:string; chain?:boolean; chang?:boolean; guardian?:boolean; style?:"절정"|"절제";
};
// Group by public byline within this review only. Multiple posts can share one experiment.
const reviewed = {
  131404:["A","측정 조건 명시 · 절제, 특화 0에 한정"],
  131367:["A","조건부 계산 · 허수와 실제 쿨 활용률 구분"],
  131395:["A","조건부 계산 · 같은 절제 계산기의 업데이트"],
  124573:["A","운용 가이드 · 패치 전 내용이 섞일 수 있음"],
  131412:["A","5분 허수 사례 · 운용도 달라 코어 단독 비교 불가"],
  131386:["B","개인 운용 · 철량추 13레벨 사례"],
  125259:["C","이관 후 일부 미확인 · 기존 운용 참고만"],
  131360:["D","트리시온 사례 · 실전 적중 보장 없음"],
  131373:["E","개인 시연 · 진입 순서 참고"],
  131415:["F","개인 시험 · 배율 일반화 불가"],
  131420:["G","조건부 계산 · 치적 시너지에 따라 재계산"],
  131408:["H","조합 비교 후기 · 사거리 제약은 다른 작성자도 언급"],
  131394:["G","타 작성자와 일치 · 스킬 포인트 여유와 짧은 사거리만"],
  131388:["E","타 작성자와 일치 · 여유 포인트와 카운터 제약만"],
  131431:["E","개인 체감 · 접근 편의성에 한정"],
  131407:["I","개인 운용 · 보조 수급량 미측정"],
  131383:["J","개인 레이드 사례 · 파티 구성과 보스가 고정됨"],
  131438:["G","방향만 확인 · 슬롯 순위와 이속 경계는 직접 계산"],
} as const;
function post(id:keyof typeof reviewed,title:string,tags:string,note:string):Entry {
  const [authorGroup,evidence]=reviewed[id];
  const style=title.includes("절제")?"절제":"절정";
  return {kind:"유저 경험",url:board+id,title,tags,note,style,authorGroup,evidence,
    chain:style==="절정" && id!==131438};
}

const ramel="https://www.youtube.com/watch?v=5ixj-r0_524&t=";
const ttuppa="https://www.youtube.com/watch?v=QyrcDB9J2X4&t=";
export const guideWaitUrl=ramel+"1066s";
const chainGuide={specificTopic:true,kind:"유저 경험",authorGroup:"C",style:"절정",chain:true,evidence:"라멜이얌의 연격 운용 예시 · 인벤 125259와 같은 작성자"} as const;
const introGuide={specificTopic:true,kind:"유저 경험",authorGroup:"P",evidence:"뚜빠의 12/29 입문 설명 · 도식 자료, 프레임 측정 및 세팅 순위 근거로 사용하지 않음"} as const;

// Review notes only. Community opinions never supply multipliers to the damage engine.
export const knowledgeVersion = "2026-12-29.7";
export const knowledge:Entry[] = [
  {kind:"공식 공지",title:"2부 전투 개편",url:"https://lostark.game.onstove.com/News/Notice/Views/13623",
    tags:"2부 백어택 백치적 초각성 도약",note:"백어택 기본 피해 보너스 5%는 적용하고 예전 백 치적 10%p는 더하지 않는다. 초각성 스킬 개편 피해와 구 도약을 중복 적용하지 않는다."},
  {kind:"계산 규칙",title:"보스 기준과 측정 범위",tags:"실측 보스 트리시온 오차 계수",
    note:"보스 방어 배율 0.46은 트리시온 단타 표본에 부합하는 계산기 설정이다. 실전 적중률과 버프 유효율은 입력값이다. 극대화는 타격별로 발생할 수 있어 다단 합계를 단타처럼 판별하지 않는다."},
  {kind:"계산 규칙",title:"전투 특성 배분",tags:"특성 신속 공이속 속도 답답 기량 특화 치명 특치 특신",
    note:"1P는 해당 특성 100, 한 항목 상한 16P. 특화는 집중 스킬 피해, 신속은 공이속과 재사용 대기시간, 치명은 치적, 기량은 적에게 주는 피해에 관여한다. 환산은 툴팁과 관측 범위 기반이다."},
  {kind:"게임 툴팁",title:"적룡포와 적룡필살 트포",tags:"적룡포 적룡필살 적필 약점 파창 치적 확치 관통 내지르기",
    note:"적룡포 파괴하는 창은 확정 치명타, 원래 치적 1%당 피해 0.6%, 치피 +60%p. 약점 포착은 네임드 이상 피해 +96%. 적룡필살 관통 필살은 확정 치명과 같은 치적 환산, 피해 +20%. 내지르기는 피해 +75%로 관통과 양립하지 않는다."},
  {kind:"게임 툴팁",title:"절정 버프와 연가심공",tags:"절정 집중 난무 연가심공 전환난무 스탠스",
    note:"절정 유지 기준 공이속 증가와 치명타 피해 증가를 두 스탠스에 반영한다. 강력한 찌르기와 전환난무의 6%들을 독립 곱으로 처리한다. 전환난무 습득 시 전환 후 10초간 치적 +4%p를 상시 유지한다고 가정하며 계산된 치적에 다시 더하지 않는다. 연가심공은 게이지 1칸을 소비해 다음 스킬 피해를 75% 올리며 전환 전 재사용할 수 없다."},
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
    kind:"계산 규칙" as const,title:"절정 "+code+" 프리셋",tags:code+" "+(code==="222"?"연격":code==="333"?"창식":"적기"),note:[...lines,...(code==="333" ? [
      "계산기 기본안은 질서 해 연가 창식, 달 청룡기, 별 맹룡 회도. 14P는 맹룡 회도 포인트이며 우회 베기 선택 시 맹룡열파 피해 +30%.",
      pinnacleSuggestions[code].engravings,
      "청맹적은 청룡진의 치명타 적중률 증가를 집중 스킬에 활용하는 순서다. 이 구성은 계산기의 시작 예시이며 2부 실전 최적값으로 확정되지 않았다."
    ] : []),pinnacleSuggestions[code].skills,pinnacleSuggestions[code].tripods,pinnacleSuggestions[code].gems].join(" "),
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
  {kind:"유저 경험",chang:true,title:"창식이 333 특성·각인",tags:"창식 333 질량 질증 아드 마효 특성 신속 기량 치명 특화 공속 이속 쿨감 쿨타임 적룡포",
    note:"창식이 333은 특화 16P 고정. 질량 증가가 기본이라 이속만 140%를 목표로 한다. 이속을 채운 뒤에도 신속의 쿨감이 유효하므로 기량·치명과 사이클 DPS를 비교한다. 적룡포 쿨 11초대도 소화 가능하다는 경험담이며 고정 목표는 아니다. 마나 효율 증가를 질증 대체로 추천하지 않는다. 아드는 같은 유물 단계·슬롯과 중첩 조건에서 실제 계산으로 비교한다."},
  {kind:"유저 경험",chang:true,title:"창식이 333 청맹적과 실전",tags:"창식 333 사이클 청맹적 청룡진 보석 가속 실전 적기 연격 비교",
    note:"창식이는 청맹적을 주로 써서 집중 스킬에 청룡진 치적을 활용한다. 사이클이 밀리지 않도록 적룡포·유성강천·굉열파·맹룡열파의 가속 보석과 실제 쿨 정렬을 먼저 본다. 연격보다 실전 부담은 덜하지만 현재 적기 113·122를 더 선호한다는 사용자 평가다. 절대적인 DPS 순위로 단정하지 않는다."},
  {kind:"유저 경험",title:"구버전 공증 실험 · 2025-07-27",tags:"서폿 공증 아드 슬롯 서포터 합연산 곱연산",
    url:"https://www.inven.co.kr/board/lostark/4821/107056",
    note:"구버전 드렉탈라스 실험은 서폿의 고정 공증을 더한 뒤 딜러의 공격력 증가율(아드 포함)을 적용한 계산과 근접했다. 2부에서 동일한지는 미검증이다."},
  {kind:"계산 규칙",title:"슬롯 강화와 공증 순서",tags:"아드 슬롯 77111 공증 저받 기습 서폿",
    note:"고정 서폿 공증을 먼저 더한 뒤 아드·코어·젬의 공격력 증가율 합계를 곱한다. 아드의 상대 공격력 효율은 고정 공증만으로 희석되지 않는다. 공이속 등 다른 버프가 달라지면 돌대 등은 다시 비교한다. +0→7 표와 +1→7의 한계 효율을 구분한다. 유물 단계는 각인에, 강화 단계는 슬롯에 유지된다."},
  {kind:"게임 툴팁",title:"아드레날린 슬롯별 중첩 효과",tags:"아드 아드레날린 슬롯 중첩 77111",
    note:"기본 중첩당 공증 0.90%에 슬롯 +1은 0.12%p, +7은 0.83%p를 더한다. 6중첩 공증은 각각 6.12%, 10.38%다. 차이 4.26%p는 최종 DPS 증가율이 아니다. 슬롯만 바꾸면 치적은 유지된다."},
  {kind:"계산 규칙",title:"만찬과 요리의 적용 범위",tags:"요리 만찬 스테이크 꼬치 아제나 축복 와인 도핑",
    note:"기본 만찬은 주스탯 4%와 공이속 5%, VIP는 주스탯 5%와 공이속 6%다. 요리는 한 종류만 만찬과 병행한다. 계산기에서 축복은 공속만 +3%p, 와인은 이속만 +3%p다. 특선 꼬치 무공 2%, 진미 꼬치 무공 1%, 채끝 정식 주스탯 12000. 무공 상승률과 최종 피해 상승률은 다르다."},
  {chain:true,kind:"유저 경험",style:"절정",title:"연격 222 아드 특성 배분",tags:"222 연격 특성 특화 신속 기량 펫 치명 배분 공속 이속 속도 아드 스탯",
    note:"아드레날린 채용 기준으로 특화 펫과 특화 16P를 고정한다. 실제 버프와 만찬을 포함해 공속과 이속이 모두 140%에 도달하는 최소 신속을 주고 나머지는 전부 기량에 배분한다. 이미 적용된 펫 효과는 다시 더하지 않는다. 공이속은 비교 기준이며 낮은 속도도 계산한다. 마효증 세팅은 별도로 비교한다."},
  {chain:true,guardian:true,kind:"유저 경험",style:"절정",title:"연격 222 에아달린 동료와 신속 0P",tags:"에아달린 동료 가디언 프론티어 일숙 가토 토벌 노신속 신속0 0신속 신속제로",
    note:"연격 222는 아드레날린 채용 여부와 관계없이 가디언 프론티어 또는 일일 가디언 토벌(일숙 가토)에서 동료 파티의 에아달린 버프(공격속도 +20%, 이동속도 +10%)를 받을 때는 신속 0P를 쓰는 사례가 있다. 질량 증가를 채용하는 경우도 있다. 이때 공격속도 감소 10%를 반영해 공속과 이속을 따로 확인한다. 이 예외를 설명할 때는 콘텐츠와 동료 조건을 함께 밝힌다. 일반 레이드에 신속 0P를 기본 추천하거나 두 속도가 모두 140%라고 단정하지 않는다."},
  {chain:true,kind:"유저 경험",style:"절정",title:"연격 222 각인서 투자 판단",tags:"각인서 유각 아드 마효 마나효율 가격 골드 가성비 비용 투자",
    note:"연격 222에서 아드레날린 유물 4단계 미만이면 현재 아드 단계와 마나 효율 증가 유물 4단계를 동일한 슬롯 강화와 전투 조건에서 비교한다. 보유 여부와 추가 비용을 구분한다. 각인서 5장당 1단계. 2026-12-28 사용자 예시 시세는 장당 아드 약 15만 골드, 마효증 약 1,200골드다. 각인서 진행도와 재고가 0일 때만 단계당 각각 75만, 6천 골드다. 실시간 가격은 별도 확인한다."},
  {chain:true,kind:"유저 경험",style:"절정",title:"연격 222 난무 조합별 운용",tags:"222 연격 난무 기본형 선풍 질풍참 반월 철량추 맹룡 4난무 경면 피면 아덴 안정성",
    note:"기본형은 모션이 간결하고 아덴 수급이 좋지만 선풍참혼과 질풍참 모두 경직 면역이 없어 끊기기 쉽다. 철량추+선풍은 철량추를 매번 써서 남는 트포를 보조 아덴기·절룡세·유틸에 투자할 수 있지만 선풍 끊김은 남는다. 철량추+맹룡은 맹룡열파가 선풍보다 약간 강하고 경직 면역으로 안정적인 대신 아덴이 부족할 수 있다. 4난무는 반월섬과 맹룡열파 모두 딜에 기여하고 청룡진 외에는 피격이상 면역이 있어 긴 모션을 보완한다. 아덴 수급도 무난하다."},
  {chain:true,kind:"유저 경험",style:"절정",title:"연격 222 보석과 보스별 실전 편차",tags:"222 연격 보석 적룡포 가속 피해 투자 실전 보스 패턴 레이드 장단점 저점 고점 적기",
    note:"적룡포 보석을 우선한다. 나머지 보석은 효율 차이가 크지 않아 일률적인 순위를 매기지 않는다. 보스가 얌전해 계속 공격할 수 있으면 연격이 유리하다. 패턴으로 사이클이 자주 끊기면 실전 저점이 크게 낮아지고, 이런 환경에서는 적기 122·113이 저점을 방어하기 쉽다."},
  // Append only. Saved conversations store source indices.
  post(131408,"철량추·맹룡과 기본형의 적중 조건","맹룡 철량추 선풍 후딜 사거리 아덴 끊김",
    "철량추와 맹룡을 묶어 수련장에서 게이지가 이어진 사례도 있지만 철량추 첫 타의 거리가 짧아 보스 이동에 취약하다. 기본형은 범위가 넓어도 선풍 후 전환 입력이 늦어질 수 있다. 한 사이클의 실제 적중과 전환 시점을 구분해 확인한다."),
  post(131394,"철량추의 여유 포인트 활용","철량추 스포 포인트 절룡세 유틸 사거리 카운터",
    "철량추를 매 난무에 재사용해 아낀 포인트는 보조 수급기나 절룡세에 투자할 수 있다. 절룡세의 반격 기회는 보스 패턴에 달려 있어 상시 피해로 잡지 않는다."),
  post(131388,"철량추 반복과 카운터 공백","철량추 카운터 절룡세 사두 스포 유틸",
    "사두룡격 레벨과 절룡세 투자를 병행한 사례다. 철량추를 게이지용으로 소모하면 돌발 카운터에 늦을 수 있어 다른 카운터 스킬과 현재 스탠스를 확인한다."),
  post(131431,"선풍 없는 4난무의 접근성","4난무 반맹회청 접근 경면 선풍 끊김",
    "반월섬·맹룡열파·회선창·청룡진 구성에서 보스에 다시 붙기 편했다는 후기다. 경직 면역과 피격 이상 면역은 스킬별 툴팁을 확인하며 이 후기로 판정하지 않는다."),
  post(131407,"회선창 이후 게이지 복구 사례","회선창 아덴 부족 수급 복구 질풍참 출수",
    "반월섬·청룡진과 회선창을 쓰는 변형에서 게이지가 부족할 때 질풍참이나 청룡출수를 보충한 사례다. 해당 스킬 장착과 쿨을 확인하고 기본 4난무 순서에 자동으로 더하지 않는다."),
  post(131383,"세르카에서 사용한 혼합 난무","세르카 난무 혼합 연격 실전 철량추 선풍",
    "선풍참혼·철량추와 반월섬·청룡진을 나눠 쓴 아드레날린 채용 사례다. 이 글의 4난무는 계산기 4난무와 구성이 다르다. 작성자도 패치 전후 우열을 확정하지 않았다."),
  post(131438,"돌대와 원한의 슬롯 교환","슬롯 77111 풀속 풀이속 돌대 돌격대장 원한",
    "돌격대장 슬롯을 올릴 때의 이득은 실제 이동속도 증가량에 따라 달라진다. 원한과 교환 전후를 같은 버프와 유물 단계에서 계산한다. 게시글의 고정 순위나 이속 기준을 그대로 사용하지 않는다."),
  ...raidReports(),
  {kind:"유저 경험",authorGroup:"C",url:motionSource,title:"라멜이얌 · 난무 시전 시간 비교표 6분 34초",tags:"프레임 모션 시전시간",
    evidence:"절제 스킬 DB 공속 140% 기본 행과 대조",note:motionScope},
  {kind:"유저 경험",authorGroup:"A",url:frameSource,title:"절제 스킬 DB · 공속과 가속 보석 조건",tags:"가속보석프레임",
    evidence:"실측 우선 · 시전 속도 10% 환산 참고 · 질풍 룬 별도",note:motionScope},
  {kind:"유저 경험",authorGroup:"A",url:spinSource,title:"회선창 · 연속 회전 종료 시점",tags:"회선창 연속회전",
    specificTopic:true,evidence:"이동 거리와 무력화가 완주 기록과 일치 · 타이밍 표에는 횟수 미표기",note:spinScope},
  {...chainGuide,url:ramel+"713s",title:"라멜이얌 · 연격 진입과 심공",tags:"오프너 진입 첫사이클 시작순서 유성공중 라멜",
    note:"반월섬과 청룡진으로 시작해 유성강천 도중 연가심공을 켜고, 준비된 적룡필살에 먼저 쓰는 예시다. 게이지가 이미 충분하면 적필부터 쓰는 선택도 있다."},
  {...chainGuide,url:ramel+"791s",title:"라멜이얌 · 교차 난무와 설명란 정정",tags:"교차 맹룡선풍 선풍맹룡 난무순서 신속전진 라멜",
    evidence:"12/26 영상 설명란 정정 우선 · 13분 11초 본문은 이전 순서",
    note:"반월섬+청룡진과 맹룡열파+선풍참혼을 번갈아 쓴다. 정정된 두 번째 난무는 심공 → 맹룡열파 → 선풍참혼(신속 전진) 순서이며 반월섬 피해 보석 대신 선풍 가속을 제안한다. 회선창을 쓰는 4난무나 기본형에 그대로 적용하지 않는다."},
  {...chainGuide,url:ramel+"942s",title:"라멜이얌 · 유성 빗나감과 백 추격",tags:"유성빗 유성미스 빗나가 아덴부족 복구 백추격 백잡",
    note:"유성이 빗나가 게이지가 부족하면 사용 가능한 난무기로 먼저 보충한다. 매 타격 백을 쫓다 순환이 밀리면 유성으로 위치를 잡고 적필과 적룡포의 백 적중을 우선하는 방법이 있다."},
  {...chainGuide,url:guideWaitUrl,title:"라멜이얌 · 청룡진과 적필 대기",tags:"적필대기 적필기다 적룡필살대기 적필쿨 심공타이밍 난무심공",
    note:"청룡진에 적필을 맞추려다 한 턴이 밀리면 순환을 우선한다. 영상에서 언급한 남은 쿨은 상황 예시다. 대기 여부는 버프 종료와 실제 사용 횟수 손실로 나눠 판단한다. 난무 심공은 반월섬 우선, 여의치 않으면 청룡진을 쓰는 예시도 있다."},
  {...introGuide,style:"절정",chain:true,url:ttuppa+"318s",title:"뚜빠 · 연격의 쿨 회복 조건",tags:"쿨초 쿨회복 쿨감원리 남은쿨 운명발동 집중강화",
    note:"집중 강화 달 14P와 적룡연격 해 14P를 확인한다. 심공으로 운명이 발동할 때 이미 재사용 대기 중인 일반 집중기의 남은 시간을 줄인다. 준비된 스킬이나 초각성 스킬에 상시 쿨감으로 적용하지 않는다."},
  {...introGuide,style:"절제",url:ttuppa+"347s",title:"뚜빠 · 절제 232 표식과 난무 순환",tags:"표식 연가비기 232사이클 232운용 232입문 뚜빠",
    note:"절제 232(연가일섬·연환 타격·환영) 예시다. 연가비기를 맞혀 표식을 유지하고 연환섬·청룡출수·열공참·선풍참혼을 이어 쓴다. 절정의 스탠스 교체나 심공 순서를 이 구성에 섞지 않는다."},
  {...introGuide,url:ttuppa+"468s",title:"뚜빠 · 플레이 방식으로 고르기",tags:"절정절제 절제절정 입문 직업선택 난이도 초보 뚜빠",
    note:"스탠스 전환과 심공 타이밍이 부담되면 난무를 꾸준히 적중시키는 절제를, 짧은 공격 기회에 주요 스킬을 몰고 싶으면 청룡진을 활용하는 절정 333을 비교한다. 영상 점수로 DPS 우열을 정하지 않는다."},
  {kind:"유저 경험",style:"절정",chain:true,specificTopic:true,authorGroup:"Q",
    url:"https://www.youtube.com/watch?v=0czXd3Um_RY&t=17s",title:"토마또 · 루메루스 연격 4난무 교대 사례",
    tags:"토마또 루메 4난무 회선청룡 회선창청룡진 맹룡반월 맹룡열파반월섬 회선창가속",
    evidence:"공속 140% 제보 · 17~24초 스킬창과 40~47초 쿨 표시 대조 · 허수 한 사례",
    note:"특16 기11 신5. 맹룡열파(빠른 준비·우회 베기·각성)와 반월섬이 한 턴, 회선창과 청룡진이 한 턴으로 보인다. 계산기 기본 4난무와 짝이 다르다. 회선창 가속 9, 나머지 세 난무기 가속 10. 확인한 다른 스킬이 480P 중 456P라 회선창은 최대 7레벨로 기본 1회 회전이다. 연속 회전 2회나 1회 중단 프레임의 근거로 쓰지 않는다. 183초 허수 기록에서 실전 CPM을 추정하지 않는다."},
  {kind:"유저 경험",style:"절정",authorGroup:"Q",url:lumeSource,
    title:"토마또 · 연격 4난무 조우와 적룡포 간격",tags:"루메루스프레임",
    evidence:"공속 140% 제보 · 32~57초 화면 탐색 · 스킬 시작 간격 · 가속 포함",
    note:[lumeCadence,lumePair,...focusNotes].join("\n")},
];

// Only rows with the cooldown column visible. Keep repeated runs by one author grouped.
function raidReports():Entry[] {
  const records = [
    [129619,"K","세르카","333","1관 두 판 60.24 / 70.35, 62.51 / 75.34. 2관 두 판 71.26 / 84.31, 69.49 / 79.19"],
    [129177,"L","세르카","333","2관 78.37 / 88.36"],
    [125074,"M","세르카","333","1관 88.88 / 84.61. 작성자가 고점으로 평가한 판"],
    [130145,"N","벨가르딘","333","1관 70.73 / 88.16"],
    [130157,"N","벨가르딘","333","2관 78.78 / 80.56"],
    [130037,"O","벨가르딘","113","2관 79.25 / 79.58"],
    [130159,"O","벨가르딘","113","2관 80.88 / 84.01. 작성자가 기믹을 맡지 않았다고 밝힘"],
  ] as const;
  return records.map(([id,authorGroup,raid,build,detail])=>({
    raid,build,authorGroup,url:board+id,style:"절정",kind:"유저 경험",
    title:raid+" 나이트메어 "+(build==="333"?"창식이 333":"적기 113")+" 전분 · "+detail.slice(0,2),
    tags:raid+" 전분 쿨비 쿨타임 활용률 "+build,
    evidence:"2026년 2부 이전 전분 캡처. 특정 파티의 사례이며 현행 기본값이나 모집단 평균이 아님",
    note:raid+" 나이트메어 "+build+"의 적룡포 / 적룡필살 순서로 본 쿨타임 비율(%). "+detail+". 다른 관문이나 적기 122로 대체하지 않는다.",
  }));
}

export function asksGuardianContext(question:string) {
  return /에아달린|가디언|프론티어|가토|노신속|신속0|0신속|신속제로/.test(question.replace(/\s/g,""));
}

export function lookupKnowledge(question:string,style:string,grid:string) {
  const text=question.replace(/\s/g,"").replaceAll("창식이","창식").replaceAll("사난무","4난무");
  const target=text.includes("절제")!==text.includes("절정") ? (text.includes("절제")?"절제":"절정") : style;
  const forChain = target==="절정" && (/연격|222/.test(text) || (grid==="222" && !/113|122|333|창식|적기/.test(text)));
  const forChang = target==="절정" && (/333|창식/.test(text) || (grid==="333" && !/222|연격|113|122|적기/.test(text)));
  const serka=/세르카|나르카/.test(text);
  const belgard=/벨가/.test(text);
  const specific=/333|창식|적기|에겐포|113|122/.test(text);
  const gates=[...text.matchAll(/([12])관/g)].map(m=>m[0]);
  const timing=guideTiming(question);
  const focused=timing?.includes("단독 시전 시간은");
  const cadence=forChain && /프레임|사이클|cpm|딜각|적필대기|적룡필살대기/i.test(text) && (!timing || /사이클|cpm/i.test(text)) && !/난무스킬별/.test(text);
  const ranked = knowledge.map((entry,index)=>{
    if(entry.url===lumeSource) {
      const include=target==="절정" && (focused || cadence || timing?.includes("루메루스"));
      return {entry:focused && !cadence?{...entry,note:timing!}:entry,index,score:include?(focused?26:18):0,hits:include?1:0};
    }
    if(focused && entry.url===motionSource)
      return {entry,index,score:0,hits:0};
    if(entry.url===motionSource) return {entry:timing?{...entry,note:timing}:entry,index,score:timing?25:0,hits:timing?1:0};
    if (entry.raid) {
      const match=target==="절정" && (entry.raid==="세르카"?serka:belgard) &&
        /전분|활용|쿨|실전|손익|감당|소화/.test(text) &&
        (!gates.length || gates.some(gate=>entry.note.includes(gate))) &&
        (specific ? (entry.build==="333"?/333|창식/.test(text):/113/.test(text)||(!/122/.test(text)&&/적기|에겐포/.test(text)))
          : entry.build===grid || grid==="222");
      return {entry,index,score:match?24:0,hits:match?1:0};
    }
    if ((entry.chang && !forChang) || (entry.chain && !forChain) || (entry.guardian && !asksGuardianContext(question))) return {entry,index,score:0,hits:0};
    const hits=entry.tags.split(" ").filter(tag=>text.includes(tag)).length +
      Number(/장단점|프리셋|내세팅/.test(text) && entry.tags.split(" ").includes(grid) && !(entry.chain && /333|창식|113|122|적기/.test(text)));
    const opposite=target==="절제"?"절정":"절제";
    const mismatch=(entry.style===opposite || entry.title.includes(opposite)) && !text.includes(opposite);
    const relevant=entry.title.includes(target) || entry.tags.split(" ").includes(grid);
    return {entry,index,score:mismatch ? 0 : hits*5 + (entry.specificTopic && hits ? 8:0) + ((entry.chain || entry.chang) && !entry.url && hits ? 6:0) + (relevant ? 1:0) + (hits && entry.kind==="계산 규칙" ? 2:0),hits};
  }).filter(x=>x.score>0 && (x.hits || x.entry.kind!=="유저 경험"));
  return ranked.sort((a,b)=>b.score-a.score).slice(0,8);
}
