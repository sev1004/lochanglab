// 2027-01-02 원문·댓글 검토. 1211은 작성자가 폐기한 순서, 851은 미검증 버그라 제외.
// 계산 값은 setup에서만 받는다. A와 B는 글 전체가 아닌 아래 요약에 대한 판정이다.
type Guide = {
  id: number;
  build: string;
  grade: "A" | "B";
  title: string;
  note: string;
  topic: RegExp;
  // 같은 작성자의 여러 글을 독립 근거로 제공하지 않는다.
  authorGroup?: string;
  cycleExample?: boolean;
};

export const tracerNotes: Guide[] = [
  {
    id: 285,
    build: "셀레111",
    grade: "A",
    topic:
      /조우|첫턴|오프닝|궁니르|슬램|불굴|동시탄착|신속|기량|보석|실버|운명/,
    title: "궁니르 준비와 슬램 트포",
    note: "각성 물약 조우 예시에서는 신궁과 헤비 보우스트링 모두 14P 이상일 때 애로우 슬램으로 운명을 켠 뒤 블리츠 샷으로 집중을 맞추고 궁니르를 오버 드로우한다. 불굴의 사격은 조준 중 피격이상 면역과 분할 사격, 동시 탄착 사격은 일괄 발사가 장점. 궁니르 피해 보석을 우선하고 신속은 쿨 소화에 맞춘다.",
  },
  {
    id: 313,
    build: "셀레333",
    grade: "A",
    topic: /초기화|각인|돌대|돌격대장|체이싱|블리츠|퓨실|특기|운명/,
    title: "특화·기량 2순환",
    note: "무명의 사수와 절제된 움직임 조합에서 체이싱 볼트로 운명을 발동하면 퓨실레이드가 초기화된다. 초기화 직전 남은 쿨과 블리츠 샷·체이싱 볼트의 이속 버프가 주력기 적중 시점까지 유지되는지 확인한다. 돌격대장 상시 최대 효율은 보장되지 않는다.",
  },
  {
    id: 389,
    build: "셀레333",
    grade: "A",
    topic: /속속|속전|신기|신속|기량|펫/,
    title: "신속·기량 운용 사례",
    note: "신속·기량형에서 체이싱 볼트와 퓨실레이드를 묶고 중간에 드로우와 일반기를 배치해 체이싱 충전을 기다린다. 속전속결을 빼는 사례다. 허수와 실전에서 쿨이 남는 정도가 다르므로 특화형에 그대로 적용하지 않는다.",
  },
  {
    id: 772,
    build: "퀘이사",
    grade: "A",
    topic:
      /광자가속|오로라|스텔라|중첩|스택|포톤|잔량|변신|해제|각인|질증|돌대|신속|기량|특성|펫/,
    title: "세 코어의 변신 운용",
    note: "치명 펫 기준 사례. 광자 가속은 변신 스킬 중심으로 이동 방향과 조준을 나눈다. 포톤 리피터는 변신 기본 공격 중심이라 진입 포톤으로 가능한 횟수를 본다. 오로라 아처는 기본 공격과 스킬을 섞어 스텔라를 강화한다. 돌격대장과 질량 증가를 함께 쓴 오로라 사례는 이동·적중 여유를 확인한다.",
  },
  {
    id: 518,
    build: "퀘이사222",
    grade: "A",
    topic: /사이클|롱보우|크로스|진입|변신|수급|빗나/,
    title: "롱 보우와 크로스 보우 연계",
    note: "일반 구간에서 롱 보우와 크로스 보우를 번갈아 쓰고 쿨이 비는 구간에 시프트로 진입해 기본 공격을 쓰는 예. 실제 수급과 빗나감에 따라 진입 시점이 달라진다.",
  },
  {
    id: 520,
    build: "퀘이사222",
    grade: "A",
    topic: /보석|겁화|가속|작열|피어싱|게일|운명|쿨/,
    title: "운명 준비와 보석",
    note: "피어싱 게일로 운명을 준비하고 퀘이사 기본 공격 피해 보석을 우선하는 사례. 가속 보석 레벨과 초각성 스킬 사용 여부에 따라 다음 턴에 게일 쿨이 남을 수 있다. 체이싱 볼트는 이동용으로 남길 수 있다.",
  },
  {
    id: 418,
    build: "셀레111",
    grade: "B",
    topic: /특신|신속|조우|첫턴|오프닝/,
    title: "특신 허수 사이클",
    note: "가속 보석과 신속으로 빈 시간을 줄인 허수 사례. 작성자도 실전에서는 같은 쿨 소화가 어렵다고 밝혔다. 신속 배분과 실버 회수 타이밍을 고정하지 않는다.",
  },
  {
    id: 519,
    build: "셀레",
    grade: "B",
    authorGroup: "celestial-pairs",
    topic: /비교|차이|전환|바꾸|vs|묶/,
    title: "111과 333 스킬 연계 비교",
    note: "111에서 슬램과 크로스컷, 피어싱 게일과 퓨실레이드, 트라이 벡터와 스텔라 트레이스를 각각 묶은 사례. 빗나갈 때 손실이 달라 허수 결과로 두 빌드의 우열을 정하지 않는다.",
  },
  {
    id: 476,
    build: "셀레333",
    grade: "B",
    authorGroup: "celestial-pairs",
    topic: /특기신|스텔라|벡터|슬램|크로스컷|위치|묶/,
    title: "특기신과 스킬 묶음",
    note: "트라이 벡터와 스텔라 트레이스, 애로우 슬램과 크로스컷을 각각 묶고 체이싱 볼트를 위치 조정에도 쓰는 예. 각인 우열은 주력기 지분과 실제 적중 여유를 따로 확인한다.",
  },
  {
    id: 845,
    build: "퀘이사222",
    grade: "B",
    topic: /3크|5롱|보석|겁화|작열/,
    title: "3크로스·5롱 보우 변형",
    note: "후반부를 조절하고 기본 공격과 스텔라, 크로스컷에 피해 보석을 쓴 사례. 작성자가 보석 변경 시 전투력 갱신 문제를 밝혀 배율 비교에는 사용하지 않는다.",
  },
  {
    id: 636,
    build: "퀘이사333",
    grade: "B",
    topic: /진입|이동기|위치|포지션|자리/,
    title: "변신 직후 위치 잡기",
    note: "변신 진입 때 이동기를 한 번만 사용해 자리 잡는 변형. 이동기 사용 빈도와 보석 구성이 다르면 그대로 적용하지 않는다.",
  },
  {
    id: 330,
    build: "셀레111",
    grade: "B",
    topic: /게일|백스텝|실버|수급|빗나|슬램|불굴|동시탄착/,
    title: "게일 교체와 실버 여유",
    note: "빗나갈 때 실버 여유를 두려고 피어싱 게일을 유지한 사례. 백스텝 스캐터로도 같은 횟수에 궁니르가 준비됐다는 반례가 있어 게일을 필수로 보거나 수급량이 같다고 단정할 수 없다.",
  },
  {
    id: 262,
    build: "셀레333",
    grade: "B",
    topic: /특신|특화|속속|속전|퓨실|각인|수급|실버|펫/,
    title: "특신과 퓨실레이드 가동률",
    note: "특화 펫과 가속 보석을 갖춘 특신 사례. 퓨실레이드에 속전속결이 적용되지 않아 다른 각인을 썼다. 펫 효과 누락과 쿨 소화를 확인하고 퓨실레이드 지분과 드로우 시전 편의를 함께 비교한다.",
  },
  {
    id: 311,
    cycleExample: true,
    build: "퀘이사111",
    grade: "B",
    topic: /사이클|해제|수동|종료|변신|포톤|잔량|연계/,
    title: "수동 해제와 변신 이후 연계",
    note: "남은 포톤으로 연계를 못 끝낼 때 수동 해제하고 멀티 샷과 체이싱 볼트를 우선한 사례. 해제 지연과 권장 포톤은 계산기가 측정한 값이 아니다.",
  },
  {
    id: 633,
    build: "퀘이사333",
    grade: "B",
    authorGroup: "aurora-trials",
    topic: /각인|신속|질증|질량증가|돌대|돌격대장/,
    title: "신속 투자와 각인 비교",
    note: "기량보다 신속을 많이 준 세팅에서 돌격대장과 질량 증가를 함께 사용한 개인 연구. 대체 각인과 효율 비교가 끝나지 않아 최적 배분의 근거로 쓰지 않는다.",
  },
  {
    id: 290,
    cycleExample: true,
    build: "퀘이사333",
    grade: "B",
    authorGroup: "aurora-trials",
    topic: /스텔라|중첩|스택|사이클|연계/,
    title: "스텔라 사용 순서",
    note: "중첩을 채워 스텔라 트레이스를 쓰는 구간과 덜 쌓고 먼저 쓰는 구간을 나눈 초기 실험. 항상 최대 중첩까지 기다리거나 조기 소모가 더 강하다고 단정하지 않는다.",
  },
];

export const tracerSource = (id: number) =>
  "https://www.inven.co.kr/board/lostark/6591/" + id;

const coreNames = [
  ["셀레", "111", /신궁|불굴|동시탄착/],
  ["셀레", "333", /무명의사수/],
  ["퀘이사", "111", /광자가속/],
  ["퀘이사", "222", /포톤리피터/],
  ["퀘이사", "333", /오로라아처/],
] as const;

function requestedBuilds(style: string, core: string, q: string) {
  const builds = new Set<string>();
  const addStyle = (s: string) => {
    for (const [name, id] of coreNames) if (name === s) builds.add(s + id);
  };
  const broad = /전체|프리셋|코어별/.test(q);
  const compare = /비교|전환|바꾸|바꿀|바꿔|갈아|대신|차이|vs/.test(q);
  const names = coreNames.filter(([, , pattern]) => pattern.test(q));
  for (const [s, id] of names) builds.add(s + id);

  // Preserve explicit pairs such as 셀레111 vs 퀘이사333.
  const pairs = [
    ...q.matchAll(
      /(셀레(?:스티얼보우)?|퀘이사(?:프로토콜)?|퀘)([123]{3})(?!\d)/g,
    ),
  ];
  const numbers = q.match(/(?<!\d)[123]{3}(?!\d)/g) ?? [];
  if (pairs.length && pairs.length === numbers.length) {
    for (const [, s, id] of pairs)
      builds.add((s.startsWith("퀘") ? "퀘이사" : "셀레") + id);
  } else if (numbers.length || !names.length) {
    const styles = new Set<string>();
    if (/셀레/.test(q)) styles.add("셀레");
    if (/퀘이사|퀘[123]/.test(q)) styles.add("퀘이사");
    if (!styles.size && broad) {
      styles.add("셀레");
      styles.add("퀘이사");
    }
    if (!styles.size) {
      if (/포톤|솔라|시프트/.test(q)) styles.add("퀘이사");
      if (/궁니르|궁그닐|퓨실|슬램/.test(q)) styles.add("셀레");
    }
    if (!styles.size) styles.add(names[0]?.[0] ?? style);
    for (const s of styles) {
      if (numbers.length) {
        for (const id of numbers) builds.add(s + id);
      } else if (broad || s !== style) addStyle(s);
      else builds.add(s + core);
    }
  }
  if (compare && builds.size === 1 && !/불굴|동시탄착/.test(q))
    builds.add(style + core);
  return builds;
}

export function tracerMaterial(style: string, core: string, question: string) {
  const q = question.toLowerCase().replace(/\s/g, "");
  const builds = requestedBuilds(style, core, q);
  const covers = (n: Guide, build: string) =>
    n.build === build ||
    (n.build === "퀘이사" && /^퀘이사(111|222|333)$/.test(build)) ||
    (n.build === "셀레" &&
      builds.has("셀레111") &&
      builds.has("셀레333") &&
      build.startsWith("셀레"));
  const targets = [...builds];
  const relevant = tracerNotes.filter((n) => targets.some((b) => covers(n, b)));
  const matches = (n: Guide) => n.topic.test(q);
  const ranked = relevant.sort(
    (a, b) => Number(matches(b)) - Number(matches(a)),
  );
  const primary = ranked.filter((n) => n.grade === "A");
  const examples = ranked.filter((n) => n.grade === "B");
  const selected = new Set<Guide>();
  const authors = new Set<string>();
  function add(n: Guide | undefined) {
    if (
      !n ||
      selected.size >= 6 ||
      (n.authorGroup && authors.has(n.authorGroup))
    )
      return;
    selected.add(n);
    if (n.authorGroup) authors.add(n.authorGroup);
  }

  // Each requested build gets a primary guide before optional variations.
  for (const build of builds) {
    const guides = primary.filter((n) => covers(n, build));
    add(
      guides.find(matches) ??
        guides.find((n) => n.build === build) ??
        guides[0],
    );
  }
  // Keep a slot per build when comparing all five, including builds covered by 772.
  if (builds.size > 1) {
    for (const build of builds) add(primary.find((n) => n.build === build));
    for (const build of builds) {
      if (primary.some((n) => n.build === build)) continue;
      const specific = examples.filter((n) => n.build === build);
      add(specific.find(matches) ?? specific.find((n) => n.cycleExample));
    }
  }
  for (const n of primary) if (matches(n)) add(n);
  for (const n of examples) if (matches(n)) add(n);
  return [...selected]
    .sort((a, b) => a.grade.localeCompare(b.grade))
    .map(({ id, build, grade, title, note }) => ({
      id,
      build,
      grade,
      title,
      note,
    }));
}
