import { t } from "../../i18n";
import { showroomStore, useShowroomSelector } from "../store/useShowroomStore";

export interface SlDialogModalProps {
  onSelectButton: (dialogId: string, objectId: string, channel: number, buttonLabel: string) => void;
}

const PAGE_SIZE = 9;

export function SlDialogModal({ onSelectButton }: SlDialogModalProps) {
  const dialog = useShowroomSelector((s) => s.activeDialog);
  if (!dialog) return null;

  const totalPages = Math.max(1, Math.ceil(dialog.buttons.length / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(totalPages - 1, dialog.page));
  const visibleButtons = dialog.buttons.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <div className="sl-dialog-modal" data-imago-window="sl-dialog" role="dialog" aria-label={`SL Dialog: ${dialog.objectName}`}>
      <div className="sl-dialog-header" data-imago-window-header>
        <div className="sl-dialog-title">
          <strong>{dialog.objectName}</strong>
          <span>Owner: {dialog.ownerName}</span>
        </div>
        <button
          type="button"
          className="sl-dialog-close"
          onClick={() => showroomStore.closeSlDialog()}
          aria-label="Ignore dialog"
        >
          ✕
        </button>
      </div>

      <div className="sl-dialog-body">{dialog.message}</div>

      <div className="sl-dialog-grid">
        {visibleButtons.map((btn) => (
          <button
            key={btn}
            type="button"
            className="sl-dialog-btn"
            onClick={() => {
              onSelectButton(dialog.id, dialog.objectId, dialog.channel, btn);
              showroomStore.closeSlDialog();
            }}
          >
            {btn}
          </button>
        ))}
      </div>

      <div className="sl-dialog-footer">
        {totalPages > 1 ? (
          <div className="sl-dialog-pager">
            <button
              type="button"
              className="sl-dialog-btn"
              disabled={safePage === 0}
              onClick={() => showroomStore.setSlDialogPage(Math.max(0, safePage - 1))}
            >
              &lt;&lt;
            </button>
            <span>
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              className="sl-dialog-btn"
              disabled={safePage >= totalPages - 1}
              onClick={() => showroomStore.setSlDialogPage(Math.min(totalPages - 1, safePage + 1))}
            >
              &gt;&gt;
            </button>
          </div>
        ) : (
          <span className="sl-dialog-ch">Ch {dialog.channel}</span>
        )}
        <button
          type="button"
          className="sl-dialog-ignore"
          onClick={() => showroomStore.closeSlDialog()}
        >
          {t("Ignore")}
        </button>
      </div>
    </div>
  );
}
