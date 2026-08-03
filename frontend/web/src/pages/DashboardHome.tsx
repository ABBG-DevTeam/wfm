import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useOne } from '@/store/useList';
export default function DashboardHome() {
  const { t } = useTranslation();
  const { data, errorCode, reload } = useOne<{ path: string }>('/dashboard/home');
  if (errorCode) return <div role="alert" className="panel p-5"><p>{t('common.errorLoad')}</p><button type="button" onClick={reload}>{t('common.retry')}</button></div>;
  if (!data) return <p role="status">{t('common.loading')}</p>;
  return <Navigate to={data.path} replace />;
}
