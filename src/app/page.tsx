import App from "@/components/App";
import { googleLearns } from "@/lib/ai";

export default function Page() {
  return <App googleLearns={googleLearns} />;
}
