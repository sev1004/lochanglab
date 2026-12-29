"use client";

import {useEffect,useRef,useState} from "react";
import {legacyOrigin,siteUrl} from "../lib/site";
import {copySettings} from "../lib/legacy-transfer";

export function ImportPrevious(){
  const [visible,setVisible]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,show]=useState("");
  const [done,finish]=useState(false);
  const cleanup=useRef<()=>void>(undefined);
  useEffect(()=>{
    setVisible(window.top===window && location.origin===new URL(siteUrl).origin);
    return ()=>cleanup.current?.();
  },[]);
  if(!visible)return null;
  function start(){
    const popup=window.open(legacyOrigin+"/transfer/","_blank","popup,width=480,height=420");
    if(!popup)return show("팝업을 허용한 뒤 다시 시도해 주세요.");
    setBusy(true);
    show("이전 주소의 저장 기록을 확인하고 있어요.");
    const receive=async (event:MessageEvent)=>{
      if(event.origin!==legacyOrigin || event.source!==popup)return;
      if(event.data==="loafit:ready")return popup?.postMessage("loafit:read",legacyOrigin);
      if(!["loafit:records","loafit:error"].includes(event.data?.type))return;
      cleanup.current?.();
      try {
        if(!event.data.data)throw Error();
        const count=await copySettings(event.data.data);
        finish(count>0);
        show(count?"가져왔어요. 현재 편집 내용을 저장한 뒤 새로고침해 주세요.":"새로 가져올 기록이 없어요.");
      } catch {show("가져오지 못한 기록이 있어요. 브라우저 저장 권한과 여유 공간을 확인해 주세요.");}
      finally {setBusy(false);}
    };
    const timer=setTimeout(()=>{
      cleanup.current?.();
      setBusy(false);
      show("이전 주소에 연결하지 못했어요. 다시 시도해 주세요.");
    },20000);
    cleanup.current=()=>{
      clearTimeout(timer);
      window.removeEventListener("message",receive);
      popup.close();
      cleanup.current=undefined;
    };
    window.addEventListener("message",receive);
  }
  return (
    <div className="previous-settings">
      <button type="button" disabled={busy} onClick={done?()=>location.reload():start}>
        {done?"새로고침":"이전 기록 가져오기"}
      </button>
      <p>이 브라우저의 기존 로아핏 세팅과 상담 기록을 복사해요. 새 주소에 이미 있는 항목과 개인 API 키는 제외해요.</p>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
