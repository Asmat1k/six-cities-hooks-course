import {useOnlineStatus} from '@/shared/lib/use-online-status/use-online-status';

export function OfflineBanner() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div className="offline-bar" role="status">
      <svg className="offline-bar__icon" aria-hidden="true">
        <use href="#icon-alert" />
      </svg>
      No connection
    </div>
  );
}
