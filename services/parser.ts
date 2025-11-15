import { Token, TokenType } from '../types';

const TOKEN_REGEX = /(->)|(\d*\.?\d+)|([a-zA-Z][a-zA-Z0-9]*)|([+\-*/^()=≡:,])/g;

const getTokenType = (value: string): TokenType => {
  if (value === '->') {
    return TokenType.ARROW;
  }
  if (/^\d*\.?\d+$/.test(value)) {
    return TokenType.NUMBER;
  }
  if (/^[a-zA-Z][a-zA-Z0-9]*$/.test(value)) {
    return TokenType.VARIABLE;
  }
  if (/^[+\-*/^]$/.test(value)) {
    return TokenType.OPERATOR;
  }
  if (/^[()]$/.test(value)) {
    return TokenType.PARENTHESIS;
  }
  if (value === '=') {
    return TokenType.EQUALS;
  }
  if (value === '≡') {
    return TokenType.DEFINITION_EQUALS;
  }
  if (value === ':') {
    return TokenType.DEFINITION_COLON;
  }
  if (value === ',') {
    return TokenType.COMMA;
  }
  return TokenType.UNKNOWN;
};

export const parseExpression = (expression: string): Token[] => {
  const sanitizedExpression = expression.replace(/\s+/g, '');
  const matches = sanitizedExpression.match(TOKEN_REGEX);

  if (!matches) {
    return [];
  }

  return matches.map((value) => ({
    id: crypto.randomUUID(),
    value,
    type: getTokenType(value),
  }));
};