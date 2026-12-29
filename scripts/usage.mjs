const token=process.env.USAGE_TOKEN;
if(!token)throw Error("운영 통계 조회용 USAGE_TOKEN이 필요합니다.");
const res=await fetch("https://lochanglab-setting-advisor.sev1004.workers.dev/internal/usage",{
  headers:{Authorization:"Bearer "+token},redirect:"error"
});
if(!res.ok)throw Error("통계 조회 실패 "+res.status);
const rows=await res.json();
const pct=(n,total)=>total?(100*n/total).toFixed(1)+"%":"—";
if(!rows.length)console.log("아직 수집된 통계가 없습니다.");
console.table(rows.map(r=>{
  const total=r.p222+r.p333+r.p113+r.p122;
  const share=n=>n+" ("+pct(n,total)+")";
  return {날짜:r.day,순방문:r.visitors,재방문:r.returningUsers,재방문율:pct(r.returningUsers,r.visitors),
    검색:r.searches,상담:r.chats,상담자:r.chatUsers,상담률:pct(r.chatUsers,r.visitors),
    평균표시초:Math.round(r.seconds/r.visitors),연격:share(r.p222),창식:share(r.p333),적기113:share(r.p113),적기122:share(r.p122)};
}));
