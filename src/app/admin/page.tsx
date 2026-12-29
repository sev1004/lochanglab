import Dashboard from "./dashboard";
import "./admin.css";

export const metadata={title:"운영 통계 · 창술사 DPS 계산기",robots:{index:false,follow:false}};
export default function Admin(){
  return <Dashboard />;
}
