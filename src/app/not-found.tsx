import Link from "next/link";
import { FileQuestion } from "lucide-react";

export default function NotFound() {
  return <section className="panel coming-panel">
    <FileQuestion size={28} aria-hidden="true" />
    <h1>Page not found</h1>
    <p>Check the address or return to the dashboard to find your tool.</p>
    <Link className="button primary" href="/">Back to dashboard</Link>
  </section>;
}

