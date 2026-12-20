import {useAppDispatch} from '@/app/store/hooks';
import {checkAuth} from '@/entities/user';
import {PageLoader, RequestError} from '@/shared/ui/page-states/page-states';

export function SessionScreen({error}: {error: string | null}) {
  const dispatch = useAppDispatch();

  return (
    <main className="page__main">
      <div className="container">
        <title>Six Cities</title>
        {error !== null ? (
          <RequestError
            text={error}
            onRetry={() => {
              void dispatch(checkAuth());
            }}
          />
        ) : (
          <PageLoader text="Checking your session…" />
        )}
      </div>
    </main>
  );
}
