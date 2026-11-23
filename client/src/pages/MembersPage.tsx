import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, memberApi } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState, ErrorMessage, LoadingState, SuccessMessage } from "../components/Feedback";
import { Icon } from "../components/Icon";
import { ResetPasswordModal } from "../components/ResetPasswordModal";
import type { ImportIssue, Member, Role } from "../types";

function AccountGroup({ title, accounts, busyId, currentUserId, onToggle, onReset }: {
  title: string;
  accounts: Member[];
  busyId: number | null;
  currentUserId?: number;
  onToggle: (member: Member) => void;
  onReset: (member: Member) => void;
}) {
  return <section className="account-group">
    <div className="section-title-row"><h3>{title}</h3><span className="section-note">{accounts.length} 人</span></div>
    {accounts.length === 0 ? <EmptyState title={`暂无${title}`} description="可通过上方单个添加或文件批量导入。" /> : <div className="member-list">{accounts.map((member) => {
      const isSelf = member.id === currentUserId;
      return <article className={`member-row${member.is_active ? "" : " inactive"}`} key={member.id}>
        <span className="avatar">{member.name.slice(0, 1)}</span>
        <div className="member-info"><strong>{member.name}</strong><span>@{member.username}</span></div>
        <span className={`account-role ${member.role}`}>{member.role === "leader" ? "部长" : "部员"}</span>
        <span className={`account-status${member.is_active ? " active" : ""}`}>{member.is_active ? "启用中" : "已停用"}</span>
        <div className="member-row-actions">
          {!isSelf && <button type="button" className="button button-quiet button-small" disabled={busyId === member.id} onClick={() => onReset(member)}><Icon name="password" size={15} />重置密码</button>}
          <button type="button" className={`button button-small ${member.is_active ? "button-quiet" : "button-secondary"}`} disabled={busyId === member.id || (isSelf && Boolean(member.is_active))} onClick={() => onToggle(member)}>{busyId === member.id ? "处理中…" : isSelf && member.is_active ? "当前账号" : member.is_active ? "停用" : "重新启用"}</button>
        </div>
      </article>;
    })}</div>}
  </section>;
}

export function MembersPage() {
  const { user } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [fileError, setFileError] = useState("");
  const [importIssues, setImportIssues] = useState<ImportIssue[]>([]);
  const [resetTarget, setResetTarget] = useState<Member | null>(null);
  const [disableTarget, setDisableTarget] = useState<Member | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await memberApi.list(true);
      setMembers(data.members);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "成员列表加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const addMember = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFormError("");
    setSuccess("");
    try {
      await memberApi.create({ name: name.trim(), username: username.trim(), password, role });
      setSuccess(`已添加${role === "leader" ? "部长" : "部员"} ${name.trim()}`);
      setName("");
      setUsername("");
      setPassword("");
      setRole("member");
      await load();
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "添加失败，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (member: Member) => {
    if (busyId !== null) return;
    // 停用是"会让对方立刻掉线"的动作，先弹确认；启用直接执行
    if (member.is_active) { setDisableTarget(member); return; }
    await applyStatus(member);
  };

  const applyStatus = async (member: Member) => {
    setBusyId(member.id);
    setError("");
    setSuccess("");
    try {
      const result = await memberApi.setStatus(member.id, !member.is_active);
      setSuccess(result.message);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "状态更新失败，请重试");
    } finally {
      setBusyId(null);
      setDisableTarget(null);
    }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob(["\uFEFF姓名,账号,初始密码,角色\r\n"], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "账号导入模板.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const importAccounts = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || importing) return;
    setImporting(true);
    setFileError("");
    setImportIssues([]);
    setSuccess("");
    try {
      const result = await memberApi.import(file);
      setSuccess(`成功导入 ${result.createdCount} 个账号`);
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      await load();
    } catch (reason) {
      if (reason instanceof ApiError && reason.details) setImportIssues(reason.details);
      setFileError(reason instanceof Error ? reason.message : "导入失败，请重试");
    } finally {
      setImporting(false);
    }
  };

  const leaders = members.filter((member) => member.role === "leader");
  const ordinaryMembers = members.filter((member) => member.role === "member");

  return <div className="page enter-animation">
    <header className="page-header"><div><p className="eyebrow">ACCOUNT DIRECTORY</p><h1>账号管理</h1><p>批量创建部长与部员账号，停用账号不会删除历史任务。</p></div><div className="page-count"><strong>{leaders.filter((member) => member.is_active).length}</strong><span>位启用部长</span></div><div className="page-count"><strong>{ordinaryMembers.filter((member) => member.is_active).length}</strong><span>位启用部员</span></div></header>
    <ErrorMessage message={error} onRetry={() => void load()} />
    <SuccessMessage message={success} />
    <div className="members-layout">
      <section className="paper-panel add-member-panel">
        <div className="section-heading"><Icon name="plus" /><div><h2>添加账号</h2><p>部长拥有相同管理权限，首次登录后建议修改密码</p></div></div>
        <form className="stack-form" onSubmit={addMember}>
          <ErrorMessage message={formError} />
          <label className="field"><span>姓名</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={50} placeholder="真实姓名" required /></label>
          <label className="field"><span>登录账号</span><input value={username} onChange={(event) => setUsername(event.target.value)} pattern="[A-Za-z0-9_.\-]{3,32}" placeholder="3–32 位字母、数字或 _ . -" autoComplete="off" required /></label>
          <label className="field"><span>初始密码</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={128} placeholder="至少 8 位" autoComplete="new-password" required /></label>
          <label className="field"><span>角色</span><select value={role} onChange={(event) => setRole(event.target.value as Role)}><option value="member">部员</option><option value="leader">部长</option></select></label>
          <button className="button button-primary" type="submit" disabled={submitting}>{submitting ? "正在添加…" : "添加账号"}</button>
        </form>
        <div className="section-divider" />
        <div className="section-heading"><Icon name="file" /><div><h2>批量导入</h2><p>Excel 或 CSV，每次最多 200 人</p></div></div>
        <form className="stack-form" onSubmit={importAccounts}>
          <ErrorMessage message={fileError} />
          {importIssues.length > 0 && <ul className="import-issue-list">{importIssues.map((issue, index) => <li key={`${issue.row}-${index}`}>第 {issue.row} 行：{issue.message}</li>)}</ul>}
          <div className="upload-control"><label className="file-picker"><Icon name="file" /><span>{file ? file.name : "选择 Excel / CSV 文件"}</span><input ref={fileInput} type="file" accept=".xlsx,.csv" onChange={(event) => { setFile(event.target.files?.[0] || null); setFileError(""); setImportIssues([]); }} /></label><button className="button button-secondary" type="button" onClick={downloadTemplate}><Icon name="download" />下载模板</button><button className="button button-primary" type="submit" disabled={!file || importing}>{importing ? "正在导入…" : "开始导入"}</button><p>四列依次为：姓名、账号、初始密码、角色；角色填写“部员”或“部长”。任意一行出错，整批不会导入。</p></div>
        </form>
      </section>
      <section className="paper-panel member-directory">
        <div className="section-title-row"><div><p className="eyebrow">LEADERS & MEMBERS</p><h2>账号名册</h2></div><span className="section-note">共 {members.length} 人</span></div>
        {loading ? <LoadingState /> : <div className="account-groups"><AccountGroup title="部长账号" accounts={leaders} busyId={busyId} currentUserId={user?.id} onToggle={(member) => void toggleStatus(member)} onReset={setResetTarget} /><AccountGroup title="部员账号" accounts={ordinaryMembers} busyId={busyId} currentUserId={user?.id} onToggle={(member) => void toggleStatus(member)} onReset={setResetTarget} /></div>}
      </section>
    </div>
    {resetTarget && <ResetPasswordModal member={resetTarget} onClose={() => setResetTarget(null)} onDone={(message) => { setResetTarget(null); setSuccess(message); void load(); }} />}
    {disableTarget && <ConfirmModal
      eyebrow="DISABLE ACCOUNT"
      title={`停用 ${disableTarget.name} 的账号？`}
      description={<>
        <p>停用后该账号会立即退出登录，无法再登录系统。</p>
        <p>历史任务、成果与统计都会保留；需要时可以随时重新启用。</p>
      </>}
      confirmLabel="停用"
      busy={busyId === disableTarget.id}
      onConfirm={() => void applyStatus(disableTarget)}
      onClose={() => setDisableTarget(null)}
    />}
  </div>;
}
