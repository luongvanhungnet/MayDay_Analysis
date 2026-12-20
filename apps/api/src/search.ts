// Use PostgreSQL's built-in translation: no unaccent extension or schema change.
const marks = 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ';
const plain =   'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd';

export const searchSql = (column:string) =>
  `translate(lower(normalize(coalesce(${column},''), NFC)),'${marks}','${plain}')`;

export function searchText(value:string) {
  return value.normalize('NFD').replace(/\p{M}/gu,'').replace(/[đĐ]/g,'d').toLowerCase().trim();
}
