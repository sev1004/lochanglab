import {siteName} from "../../lib/site";
import Dashboard from "./dashboard";
import "./admin.css";

export const metadata={title:"운영 통계 · "+siteName,alternates:null,robots:{index:false,follow:false}};
export default function Admin(){
  return <Dashboard />;
}
