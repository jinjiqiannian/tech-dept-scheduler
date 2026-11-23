import { useState, type FormEvent } from "react";
import { memberApi } from "../api/client";
import type { Member } from "../types";
import { ErrorMessage } from "./Feedback";
import { Modal } from "./Modal";

interface ResetPasswordModalProps {
  member: Member;
  onClose: () => void;
  onDone: (message: string) => void;
}

export function ResetPasswordModal({ member, onClose, onDone }: ResetPasswordModalProps) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (password.length < 8) { setError("新密码至少 8 位"); return; }
    if (password !== confirmation) { setError("两次输入的密码不一致"); return; }
    setSubmitting(true);
    setError("");
    try {
      const result = await memberApi.resetPassword(member.id, password);
      onDone(result.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "重置失败，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title={`重置 ${member.name} 的密码`} eyebrow="RESET PASSWORD" onClose={onClose}>
      <form className="stack-form" onSubmit={submit}>
        <p className="form-note">重置后该账号会被立即退出登录，需要用新密码重新登录。请当面或私下把新密码告知本人，不要在群里发。</p>
        <ErrorMessage message={error} />
        <label className="field"><span>新密码</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={128} placeholder="至少 8 位" autoComplete="new-password" required autoFocus /></label>
        <label className="field"><span>确认新密码</span><input type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} minLength={8} maxLength={128} placeholder="再输入一次" autoComplete="new-password" required /></label>
        <div className="form-actions">
          <button className="button button-quiet" type="button" onClick={onClose} disabled={submitting}>取消</button>
          <button className="button button-primary" type="submit" disabled={submitting}>{submitting ? "正在重置…" : "确认重置"}</button>
        </div>
      </form>
    </Modal>
  );
}
