import "./release-guide.css";

import steps from "../data/usage-guide.json";

const chapters = [
  ["검색과 세팅 비교", 0, 6],
  ["전투 조건과 서포터", 6, 8],
  ["스킬·보석·각인과 프리셋", 8, 14],
  ["장비와 장신구", 14, 16],
  ["사이클과 피해 분석", 16, 18],
  ["추천·상담과 공유", 18, steps.length],
] as const;

export function NoticePage({version, guide}:{version:string; guide:()=>void}) {
  return (
    <section className="workspace information-workspace release-info">
      <h1>공지사항</h1>
      <article className="notice-card">
        <span className="notice-version">v{version}</span>
        <h2>로스트아크 2부에 맞춰 창술사 DPS 시뮬레이터를 개편했습니다</h2>
        <p>캐릭터를 한 번 불러오면 장비와 전투 세팅을 자유롭게 바꾸며 예상 DPS를 비교할 수 있습니다.</p>
        <ul>
          <li>전투 특성, 각인, 보석, 아크 그리드와 장비 성장 계산을 2부 기준으로 바꿨습니다.</li>
          <li>절정 프리셋 4종과 연격 세부 구성을 추가했습니다. 사이클별 사용 횟수와 버프 적용 횟수도 조정할 수 있습니다.</li>
          <li>현재 보유한 각인서와 코어로 변경안을 비교하고, 여러 세팅을 저장하거나 링크로 공유할 수 있습니다.</li>
        </ul>
        <button type="button" onClick={guide}>사용법 보기 →</button>
      </article>
    </section>
  );
}

export function UsagePage({start}:{start:()=>void}) {
  return (
    <section className="workspace information-workspace release-info">
      <h1>창술사 DPS 시뮬레이터 사용법</h1>
      <p>처음이라면 첫 장에서 특성 1P를 옮기고 두 안을 비교해 보세요. 화면은 이름을 바꾼 예시 캐릭터로 촬영했습니다. 예상 DPS는 실제 전투 기록과 다를 수 있습니다.</p>
      <div className="guide-chapters">
        {chapters.map(([label,from,to]) => (
          <details key={label} open={from === 0}>
            <summary>{label} · {from + 1}–{to}</summary>
            <div className="release-steps">
              {steps.slice(from,to).map(step => (
                <article key={step.file}>
                  <h2><span>{step.file.slice(0,2)}</span>{step.title}</h2>
                  <strong>{step.path}</strong>
                  <p>{step.body}</p>
                  <a href={"./guide/" + step.file} target="_blank" rel="noopener noreferrer" aria-label={step.title + " 화면 크게 보기"}>
                    <img src={"./guide/" + step.file} alt={step.path + " 예시 화면"} width={step.width} height={step.height} loading="lazy" />
                  </a>
                  <p>{step.tip}</p>
                </article>
              ))}
            </div>
          </details>
        ))}
      </div>
      <button type="button" onClick={start}>시뮬레이션으로 돌아가기 →</button>
    </section>
  );
}
