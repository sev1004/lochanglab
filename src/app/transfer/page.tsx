"use client";

import {useEffect,useState} from "react";
import {legacyOrigin,siteUrl} from "../../lib/site";
import {previousSettings} from "../../lib/legacy-transfer";

export default function Transfer(){
  const [status,show]=useState("새 로아핏에서 이전 기록 가져오기를 눌러 주세요.");
  useEffect(()=>{
    if(location.origin!==legacyOrigin || !window.opener)return;
    const target=new URL(siteUrl).origin;
    const parentWindow=window.opener;
    const receive=async (event:MessageEvent)=>{
      if(event.origin!==target || event.source!==parentWindow || event.data!=="loafit:read")return;
      window.removeEventListener("message",receive);
      show("이 브라우저에 저장된 기록을 읽고 있어요.");
      try {
        parentWindow.postMessage({type:"loafit:records",data:await previousSettings()},target);
      } catch {
        parentWindow.postMessage({type:"loafit:error"},target);
      }
    };
    window.addEventListener("message",receive);
    parentWindow.postMessage("loafit:ready",target);
    return ()=>window.removeEventListener("message",receive);
  },[]);
  return (
    <main className="empty-start">
      <h1>로아핏 기록 이전</h1>
      <p role="status">{status}</p>
    </main>
  );
}
