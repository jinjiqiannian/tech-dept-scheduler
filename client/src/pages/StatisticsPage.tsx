import { useCallback, useEffect, useState } from "react";
import { statisticsApi } from "../api/client";
import { EmptyState, ErrorMessage, LoadingState } from "../components/Feedback";
import type { Workload } from "../types";
import { dateKey } from "../utils/date";

export function StatisticsPage() {
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [date, setDate] = useState(dateKey(new Date()));
  const [workload, setWorkload] = useState<Workload[]>([]);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await statisticsApi.workload(period, date);
      setWorkload(data.workload);
      setRange(data.range);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "统计数据加载失败");
    } finally {
      setLoading(false);
    }
  }, [period, date]);

  useEffect(() => { void load(); }, [load]);

  const rangeLabel = range ? `${new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" }).format(new Date(range.from))} — ${new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" }).format(new Date(new Date(range.to).getTime() - 1))}` : "";

  return (
    <div className="page enter-animation">
      <header className="page-header"><div><p className="eyebrow">WORKLOAD REPORT</p><h1>工作量统计</h1><p>状态数量与两类逾期分别统计，不含已取消安排。</p></div></header>
      <section className="statistics-controls paper-panel"><div className="segmented-control"><button type="button" className={period === "week" ? "active" : ""} onClick={() => setPeriod("week")}>按周统计</button><button type="button" className={period === "month" ? "active" : ""} onClick={() => setPeriod("month")}>按月统计</button></div><label className="field compact-field"><span>{period === "week" ? "选择所在周" : "选择月份"}</span>{period === "week" ? <input type="date" value={date} onChange={(event) => event.target.value && setDate(event.target.value)} /> : <input type="month" value={date.slice(0, 7)} onChange={(event) => event.target.value && setDate(`${event.target.value}-01`)} />}</label><div className="statistics-range"><span>统计周期</span><strong>{rangeLabel || "—"}</strong></div></section>
      <ErrorMessage message={error} onRetry={() => void load()} />
      <section className="workload-panel paper-panel">
        <div className="section-title-row"><div><p className="eyebrow">MEMBER BREAKDOWN</p><h2>部员任务明细</h2></div><span className="section-note">共 {workload.length} 位部员</span></div>
        {loading ? <LoadingState label="正在汇总任务状态…" /> : workload.length === 0 ? <EmptyState title="没有成员数据" description="请先在成员管理中添加部员。" /> : <div className="table-scroll"><table className="workload-table"><thead><tr><th>部员</th><th>待领取</th><th>已领取</th><th>进行中</th><th>已完成</th><th>调整中</th><th className="overdue-column">领取逾期</th><th className="overdue-column">完成逾期</th></tr></thead><tbody>{workload.map((row) => <tr key={row.memberId} className={row.isActive ? "" : "inactive"}><td><div className="table-member"><span className="avatar small">{row.memberName.slice(0, 1)}</span><div><strong>{row.memberName}</strong>{!row.isActive && <small>已停用</small>}</div></div></td><td data-label="待领取">{row.pending}</td><td data-label="已领取">{row.accepted}</td><td data-label="进行中">{row.inProgress}</td><td data-label="已完成" className="completed-number">{row.completed}</td><td data-label="调整中">{row.adjustmentRequested}</td><td data-label="领取逾期" className={row.claimOverdue ? "overdue-number" : ""}>{row.claimOverdue}</td><td data-label="完成逾期" className={row.completionOverdue ? "overdue-number" : ""}>{row.completionOverdue}</td></tr>)}</tbody></table></div>}
      </section>
      <p className="statistics-footnote">注：“已领取”表示尚未开始；领取逾期与完成逾期是两个独立维度，可能同时计入。</p>
    </div>
  );
}
