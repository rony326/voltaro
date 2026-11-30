import config from '../../../app.config.json' with { type: 'json' };

/** Einzige Quelle für Produktname und davon abgeleitete Kennungen. */
export const APP = {
  id: config.id,
  displayName: config.displayName,
  fileExtension: config.fileExtension,
} as const;
