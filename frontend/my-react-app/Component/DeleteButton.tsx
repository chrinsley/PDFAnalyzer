export default function DeleteButton({ onDelete, label = 'Delete item', disabled = false }) {
  return (
    <button
      type="button"
      className="delete-pdf-button"
      onClick={onDelete}
      aria-label={label}
      title={label}
      disabled={disabled}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 6h18" />
        <path d="M8 6V4h8v2" />
        <path d="M19 6l-1 14H6L5 6" />
        <path d="M10 11v5M14 11v5" />
      </svg>
    </button>
  );
}
