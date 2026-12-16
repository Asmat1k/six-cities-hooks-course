const STALLED_AFTER_MS = 500;

type UpdateCallback = () => void | Promise<void>;
interface CallbackOptions {
  update?: UpdateCallback;
  types?: string[] | null;
}
type StartViewTransitionArgument = UpdateCallback | CallbackOptions;

export function installViewTransitionStallGuard(): void {
  if (typeof document.startViewTransition !== 'function') {
    return;
  }

  const nativeStartViewTransition = document.startViewTransition.bind(document);

  document.startViewTransition = (rawArgument) => {
    const argument = rawArgument as StartViewTransitionArgument | undefined;

    if (argument === undefined) {
      return nativeStartViewTransition();
    }

    let updateStarted = false;
    const originalUpdate = typeof argument === 'function' ? argument : argument.update;
    const wrappedUpdate = (): void | Promise<void> => {
      updateStarted = true;

      return originalUpdate?.();
    };
    const patchedArgument: StartViewTransitionArgument =
      typeof argument === 'function' ? wrappedUpdate : {...argument, update: wrappedUpdate};

    const transition = nativeStartViewTransition(patchedArgument);

    const stalledCheck = window.setTimeout(() => {
      if (!updateStarted) {
        transition.skipTransition();
      }
    }, STALLED_AFTER_MS);

    const stopStalledCheck = () => {
      window.clearTimeout(stalledCheck);
    };

    transition.finished.then(stopStalledCheck, stopStalledCheck);

    return transition;
  };
}
