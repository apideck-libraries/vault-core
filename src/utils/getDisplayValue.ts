export const getDisplayValue = (value: any) => {
  if (value === undefined || value === null) return '';
  if (typeof value === 'boolean') return value.toString();
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    if (value[0] !== null && typeof value[0] === 'object') {
      // Find first non-null value and create new object with just that key-value pair
      const firstObj = value[0];
      const nonNullKey = Object.entries(firstObj).find(
        ([_, val]) => val !== null
      )?.[0];
      const result = nonNullKey
        ? { [nonNullKey]: firstObj[nonNullKey] }
        : firstObj;
      return `[${JSON.stringify(result, null, 2)}]`;
    }
    return `[${value.slice(0, 2).join(', ')}${value.length > 2 ? '...' : ''}]`;
  }
  return value;
};
