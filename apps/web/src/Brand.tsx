/** The mark and the name of the tool. A press says what the tool is. */
export function Brand({ onPress }: { onPress(): void }) {
  return (
    <div className="brand">
      <button type="button" title="About this tool" onClick={onPress}>
        <svg width="26" height="24" viewBox="0 0 26 24" aria-hidden="true">
          <circle cx="7" cy="17.5" r="5.5" />
          <circle cx="19" cy="17.5" r="5.5" />
          <circle cx="13" cy="7" r="5.5" />
        </svg>
        <span>Holdfast Config Builder</span>
      </button>
    </div>
  );
}
