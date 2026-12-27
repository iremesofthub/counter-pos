import { loginName } from "@/lib/login";
import { dateTime, Empty, Section } from "../shared";
import type { TabProps } from "./types";

export function Activity({ details }: TabProps) {
  return (
    <Section title="Latest changes">
      {details.activity.length === 0 ? <Empty>Nothing recorded yet.</Empty> : (
        <table className="table">
          <thead><tr><th>What happened</th><th className="max-sm:hidden">By</th></tr></thead>
          <tbody>
            {details.activity.map((a, i) => (
              <tr key={i}>
                <td className="break-words">
                  <span className="font-medium">{a.action}</span>{a.detail && `: ${a.detail}`}
                  <div className="text-xs text-muted">{dateTime(a.at)}<span className="sm:hidden">{a.by && ` · ${loginName(a.by)}`}</span></div>
                </td>
                <td className="break-all max-sm:hidden">{loginName(a.by ?? "") || "Unknown"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  );
}
