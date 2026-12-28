import { useImperativeHandle, useRef, useState } from "react";
import { encodeSetting, createShortLink, resolveSetting, decodeSetting, presetReference } from "../lib/share-setting";
import type { SavedSettingSnapshot } from "./setting-types";
import { endpoint } from "./setting-advisor";
import "./dps-tools.css";

export type OptionRow = {notes?: string[]; label: string; dps: number | null; apply: () => void};
export type Tool = "보석 효율" | "특성 1P" | "프리셋 비교" | "공유 URL";
export function DpsTools({current, compare, openRef, onImport}: {
  onImport: (snapshot:SavedSettingSnapshot) => void;
  current: SavedSettingSnapshot;
  compare: (tool:Tool, target:number) => Promise<OptionRow[]>;
  openRef: React.Ref<(tool:Tool) => void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const run = useRef(0);
  const [tool,setTool] = useState<Tool>();
  const [target,setTarget] = useState(0);
  const [rows,setRows] = useState<OptionRow[]>([]);
  const [link,setLink] = useState("");
  const [pasted,paste] = useState("");
  const [incoming,receive] = useState<SavedSettingSnapshot>();
  const [tokenText,setToken] = useState("");
  const [busy,setBusy] = useState(false);
  const refsKey = "glavier.references.v1";
  function references(): {label:string;token:string}[] {
    try {
      const data = JSON.parse(localStorage.getItem(refsKey) ?? "[]");
      return Array.isArray(data) ? data : [];
    } catch { return []; }
  }
  const [refs,setRefs] = useState<ReturnType<typeof references>>([]);
  function storeRefs(items: typeof refs) {
    try {
      localStorage.setItem(refsKey,JSON.stringify(items));
      setRefs(items);
      setStatus("이 브라우저에 저장했습니다.");
    } catch { setStatus("브라우저 저장 공간을 확인하세요."); }
  }
  async function handle(action:"short"|"read"|"save", saved?:string) {
    const id = ++run.current;
    setBusy(true);
    setStatus("처리 중…");
    try {
      if (action === "short") {
        const next = await createShortLink(tokenText);
        if (id !== run.current) return;
        setLink(next);
        setStatus("짧은 링크 생성 완료 · 30일간 유효");
      } else if (action === "read") {
        const data = saved ? await decodeSetting(saved) : await resolveSetting(pasted.trim());
        if (id !== run.current) return;
        receive(data);
        setStatus("아래 구성을 확인한 뒤 열어보세요.");
      } else {
        const data = incoming ?? current;
        const token = await encodeSetting(data);
        if (id !== run.current) return;
        const label = data.character.name + " · " + (data.character.arkGrid.shorthand ?? data.character.buildName) + " · " + new Date().toLocaleString("ko-KR");
        storeRefs([{label,token},...references().filter(x => x.token !== token)]);
      }
    } catch {
      if (id === run.current) setStatus(action === "short" ? "단축 서버에 저장하지 못해 원본 링크를 유지합니다." : "링크 만료 또는 데이터 오류입니다.");
    } finally { if (id === run.current) setBusy(false); }
  }
  const [status,setStatus] = useState("");
  const base = current.comparisonSummary?.expectedDps;
  async function open(next:Tool, level = 0) {
    const token = ++run.current;
    setTool(next);
    setTarget(level);
    setRows([]);
    setLink("");
    setBusy(false);
    setToken("");
    paste("");
    receive(undefined);
    setRefs(references());
    setStatus("준비 중…");
    dialog.current?.showModal();
    await new Promise(resolve => setTimeout(resolve,30));
    try {
      if (next === "공유 URL") {
        const data = await encodeSetting(current);
        if (token !== run.current) return;
        setToken(data);
        setLink(location.origin + location.pathname + "#setting=" + data);
        setStatus("");
      } else {
        const result = await compare(next, level);
        if (token !== run.current) return;
        setRows(result.sort((a,b) => (b.dps ?? -1) - (a.dps ?? -1)));
        setStatus(result.length ? "" : "변경 가능한 항목이 없습니다.");
      }
    } catch {
      if (token === run.current) setStatus("세팅을 처리하지 못했습니다. 입력값을 확인하세요.");
    }
  }
  useImperativeHandle(openRef, () => open);
  return (
    <div className="dps-tools" style={{display:"contents"}}>
      <dialog ref={dialog} onClose={() => { run.current++; setRows([]); }} aria-label={tool}>
        <header>
          <strong>{tool}</strong>
          <button onClick={() => dialog.current?.close()}>닫기</button>
        </header>
        {tool === "공유 URL" ? <>
          <div className="link-panel">
            {endpoint() && <>
            <p>짧은 링크를 만들면 캐릭터·서포터와 세팅이 서버에 30일 저장됩니다. 링크를 가진 사람은 누구나 열 수 있습니다.</p>
            <button disabled={busy || !link.includes("#setting=")} onClick={() => void handle("short")}>짧은 링크 만들기</button>
            </>}
            <input readOnly aria-label="공유 링크" value={link} onFocus={e => e.target.select()} />
            <button disabled={!link || busy} onClick={async () => {
              try { await navigator.clipboard.writeText(link); setStatus("복사했습니다."); }
              catch { setStatus("링크를 선택해 직접 복사하세요."); }
            }}>링크 복사</button>
            {link.includes("#s=") && (
              <button onClick={() => setLink(location.origin+location.pathname+"#setting="+tokenText)}>원본 링크 보기</button>
            )}
            {["localhost","127.0.0.1"].includes(location.hostname) && <p>로컬 링크는 이 PC의 서버에서만 열립니다.</p>}
            <h3>프리셋 참고용 세팅</h3>
            <input aria-label="받은 링크" placeholder="받은 세팅 URL 붙여넣기" disabled={busy} value={pasted}
              onChange={e => {paste(e.target.value);receive(undefined);}} />
            <button disabled={busy || !pasted.trim()} onClick={() => void handle("read")}>구성 확인</button>
            {incoming && <>
              <p>{incoming.character.name} · {incoming.character.arkGrid.cores.map(c => c.name).join(" / ")}</p>
              <p>{incoming.character.skills.filter(s => incoming.visibleSkillIds.includes(s.id)).map(s => s.name+" Lv."+s.level).join(" · ")}</p>
              <button disabled={busy} onClick={() => {dialog.current?.close();onImport(incoming);}}>참고 세팅 열기</button>
            </>}
            <button disabled={busy || (!!pasted && !incoming)} onClick={() => void handle("save")}>
              {incoming ? "받은 세팅 보관" : "현재 세팅 보관"}
            </button>
            <button disabled={!!pasted && !incoming} onClick={async () => {
              try {
                await navigator.clipboard.writeText(JSON.stringify(presetReference(incoming ?? current),null,2));
                setStatus("프리셋 구성 JSON을 복사했습니다.");
              } catch { setStatus("클립보드 접근을 허용해주세요."); }
            }}>프리셋 자료 복사</button>
            <p>캐릭터 이름과 장비 원문을 제외한 특성·스킬·트포·각인·보석·코어·사이클을 복사합니다.</p>
            {refs.map((x,i) => (
              <div className="reference-row" key={i}>
                <button disabled={busy} onClick={() => void handle("read",x.token)}>{x.label}</button>
                <button disabled={busy} onClick={() => storeRefs(refs.filter(item=>item!==x))}>삭제</button>
              </div>
            ))}
          </div>
        </> : <>
          <p>현재 DPS {base?.toLocaleString("ko-KR",{maximumFractionDigits:0}) ?? "—"} · 한 항목씩 적용한 예상값</p>
          {tool === "보석 효율" && <label>목표 레벨
            <select value={target} onChange={e => void open("보석 효율",Number(e.target.value))}>
              <option value={0}>각 보석 +1</option>
              {Array.from({length:11},(_,i) => <option key={i} value={i+2}>{i+2}레벨</option>)}
            </select> · DPS 증가량 순
          </label>}
          {rows.map(({label,dps,apply,notes}) => {
            const delta = base && dps != null ? (dps/base - 1)*100 : null;
            return (
              <div className="dps-option" key={label}>
                {notes ? (
                  <details>
                    <summary>{label}</summary>
                    <p>강점 · {notes[0]}</p>
                    <p>주의 · {notes[1]}</p>
                  </details>
                ) : <span>{label}</span>}
                <strong>{dps == null ? "계산 불가" : (dps/1e8).toFixed(3)+"억"}</strong>
                <b data-sign={Math.sign(delta ?? 0)}>{delta == null ? "—" : (delta > 0 ? "+" : "") + delta.toFixed(3)+"%"}</b>
                <button disabled={dps == null} onClick={() => { dialog.current?.close(); apply(); }}>적용</button>
              </div>
            );
          })}
        </>}
        <p role="status" className="tool-status">{status}</p>
      </dialog>
    </div>
  );
}
