/* Flowboard — 70-attachments.js
   Loaded as a classic script (works over file://). See index.html for order. */
'use strict';

  /* ------------------------------ attachments ------------------------------ */
  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  function pickAttachments() {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const files = Array.from(input.files || []);
      input.remove();
      if (!files.length) return;
      let added = 0;
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          toast(`“${file.name}” is larger than 25 MB.`);
          continue;
        }
        try {
          const key = uid('att');
          await idbPut(key, file); // binary stays in IndexedDB, not localStorage
          card.attachments.push({
            id: key,
            blobKey: key,
            syncPending: true,
            name: file.name,
            size: file.size,
            type: file.type || 'application/octet-stream',
            ts: Date.now(),
          });
          added++;
        } catch (err) {
          toast(`Could not store “${file.name}”.`);
        }
      }
      if (added) {
        card.updatedAt = Date.now();
        logCard(card, `You added ${added} attachment${added === 1 ? '' : 's'}`, 'paperclip');
        logActivity(board, `You added ${added} attachment${added === 1 ? '' : 's'} to “${card.title}”`, 'paperclip', '', card.id);
        markDirty();
        save();
        render();
        renderModal();
        toast(`${added} attachment${added === 1 ? '' : 's'} added`);
      }
    });
    input.click();
  }

  function openAttachmentMenu(anchor, attId) {
    const ctx = modalContext();
    if (!ctx) return;
    const { board, card } = ctx;
    const att = card.attachments.find((a) => a.id === attId);
    if (!att) return;
    const items = [
      {
        label: 'Download',
        icon: 'download',
        onSelect: async () => {
          const url = att.data || (await blobUrl(att.blobKey || att.id));
          if (!url) return toast('Attachment data is unavailable.');
          const a = document.createElement('a');
          a.href = url;
          a.download = att.name;
          a.click();
        },
      },
    ];
    if (att.type.startsWith('image/')) {
      items.push({
        label: 'Use as cover',
        icon: 'image',
        onSelect: () => {
          card.cover = { type: 'image', value: att.data || att.blobKey || att.id };
          card.updatedAt = Date.now();
          save();
          render();
          renderModal();
        },
      });
    }
    items.push({
      label: 'Remove attachment',
      icon: 'trash',
      danger: true,
      onSelect: () => {
        card.attachments = card.attachments.filter((a) => a.id !== att.id);
        if (card.cover?.type === 'image' && (card.cover.value === att.data || card.cover.value === (att.blobKey || att.id))) card.cover = null;
        idbDelete(att.blobKey || att.id).catch(() => {});
        blobUrls.delete(att.blobKey || att.id);
        logCard(card, `You removed “${att.name}”`, 'paperclip');
        card.updatedAt = Date.now();
        save();
        render();
        renderModal();
        toast('Attachment removed');
      },
    });
    openMenu(anchor, items);
  }
