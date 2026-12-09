import { Spinner } from "./submit-button";

/** Shown at once when a page is opened, while its data loads. */
export function PageLoading() {
  return (
    <div className="grid min-h-[70vh] flex-1 place-items-center text-leaf" role="status" aria-live="polite">
      <span className="scale-150">
        <Spinner />
      </span>
    </div>
  );
}
