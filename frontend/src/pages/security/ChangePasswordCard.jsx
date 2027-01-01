// Change password. The server re-hashes with PBKDF2 and ends every other session.
import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import API from '../../api';
import { useAuth } from '../../context/AuthContext';
import { Alert, Button, Card, CardHeader } from '../../components/ui';
import PasswordChecklist from '../../components/auth/PasswordChecklist';
import PasswordInput from '../../components/auth/PasswordInput';
import { validatePassword } from '../../components/auth/passwordPolicy';
import { errorMessage, fieldErrors, redirectIfSessionExpired } from '../../components/auth/errors';

const EMPTY = { currentPassword: '', newPassword: '', confirm: '' };

export default function ChangePasswordCard() {
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [alert, setAlert] = useState(null);
  const [loading, setLoading] = useState(false);

  const set = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    if (errors[field]) setErrors((errs) => ({ ...errs, [field]: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setAlert(null);
    const errs = {};
    if (!form.currentPassword) errs.currentPassword = 'Enter your current password';
    const policy = validatePassword(form.newPassword, { email: user?.email, name: user?.name });
    if (policy) errs.newPassword = policy;
    else if (form.newPassword === form.currentPassword) errs.newPassword = 'Choose a different password';
    if (form.confirm !== form.newPassword) errs.confirm = 'Passwords do not match';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true);
    try {
      const { data } = await API.post(
        '/auth/change-password',
        { currentPassword: form.currentPassword, newPassword: form.newPassword },
        { skipAuthRedirect: true }
      );
      setForm(EMPTY);
      setAlert({ variant: 'success', message: data?.message || 'Password changed. You were signed out on your other devices.' });
    } catch (err) {
      if (redirectIfSessionExpired(err)) return;
      const perField = fieldErrors(err);
      if (Object.keys(perField).length) setErrors(perField);
      else setAlert({ variant: 'error', message: errorMessage(err, "Couldn't change your password.") });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader
        icon={<KeyRound size={18} aria-hidden="true" />}
        title="Change password"
        subtitle="Changing your password signs you out on every other device."
      />
      {alert && <Alert variant={alert.variant} className="mb-4" onClose={() => setAlert(null)}>{alert.message}</Alert>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <PasswordInput
          label="Current password"
          autoComplete="current-password"
          value={form.currentPassword}
          onChange={set('currentPassword')}
          error={errors.currentPassword}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordInput
            label="New password"
            autoComplete="new-password"
            value={form.newPassword}
            onChange={set('newPassword')}
            error={errors.newPassword}
            maxLength={128}
          />
          <PasswordInput
            label="Confirm new password"
            autoComplete="new-password"
            value={form.confirm}
            onChange={set('confirm')}
            error={errors.confirm}
            maxLength={128}
          />
        </div>
        {form.newPassword && <PasswordChecklist password={form.newPassword} email={user?.email} name={user?.name} />}
        <div className="flex justify-end">
          <Button type="submit" loading={loading}>Change password</Button>
        </div>
      </form>
    </Card>
  );
}
