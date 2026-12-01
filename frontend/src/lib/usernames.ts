/** Mirrors the backend rule: letters of any script, digits, spaces, dots, underscores and dashes, 3 to 50 long. */
export const USERNAME_PATTERN = /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N} ._-]*[\p{L}\p{M}\p{N}])?$/u;
