import {useState, type ReactNode} from 'react';
import {Provider} from 'react-redux';
import {configureAppStore} from '@/app/store/store';
import {login} from '@/entities/user';
import {MOCK_AUTH_INFO} from '@/mocks/auth';

export function TestStoreProvider({children, authorized = false}: {children: ReactNode; authorized?: boolean}) {
  const [store] = useState(() => {
    const testStore = configureAppStore();

    if (authorized) {
      testStore.dispatch(login.fulfilled(MOCK_AUTH_INFO, 'test', {email: MOCK_AUTH_INFO.email, password: 'test'}));
    }

    return testStore;
  });

  return <Provider store={store}>{children}</Provider>;
}
