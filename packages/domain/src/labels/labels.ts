// Label keys for the label system's own messages (saving, resetting and validating wording),
// with English defaults. Same rules as every other label: no hard-coded text.
export const LABELS_ERROR_LABELS = {
  'labels.error.generic': 'Something went wrong while saving the wording. Please try again.',
  'labels.error.not_allowed': 'You do not have permission to change the wording for this event.',
  'labels.error.unknown_key': 'That text does not exist and cannot be reworded.',
  'labels.error.empty': 'The wording cannot be empty.',
  'labels.error.too_long': 'The wording is too long.',
  'labels.error.control_chars': 'The wording contains characters that are not allowed.',
  'labels.error.bad_placeholder': 'The wording uses a placeholder that this text does not support.',
} as const;
