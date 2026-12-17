export function toTitleCase(input?: string | null): string {
  if (!input) {
    return '';
  }
  return input
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(word =>
      word.length > 0
        ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
        : '',
    )
    .join(' ');
}

export function getFirstNameTitleCase(fullName?: string | null): string | undefined {
  if (!fullName) {
    return undefined;
  }
  const first = fullName.trim().split(/\s+/)[0];
  if (!first) {
    return undefined;
  }
  return toTitleCase(first);
}

export function getInitials(fullName?: string | null): string {
  if (!fullName) {
    return 'TD';
  }
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'TD';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}
