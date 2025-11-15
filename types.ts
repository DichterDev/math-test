export enum TokenType {
  NUMBER = 'number',
  OPERATOR = 'operator',
  VARIABLE = 'variable',
  PARENTHESIS = 'parenthesis',
  EQUALS = 'equals',
  DEFINITION_EQUALS = 'definition_equals',
  DEFINITION_COLON = 'definition_colon',
  ARROW = 'arrow',
  COMMA = 'comma',
  UNKNOWN = 'unknown',
}

export interface Token {
  id: string;
  value: string;
  type: TokenType;
}

export type RenderNode =
  | { type: 'token'; token: Token; originalIndex: number; }
  | { type: 'exponent'; base: RenderNode[]; power: RenderNode[]; id: string }
  | { type: 'fraction'; numerator: RenderNode[]; denominator: RenderNode[]; id: string }
  | { type: 'group'; children: RenderNode[]; openParen: Token; closeParen: Token; id: string; openParenIndex: number; closeParenIndex: number; };

export interface EditorState {
  id: string;
  tokens: Token[];
}

// --- New Definition System ---

export interface VariableDefinition {
  type: 'variable';
  value: number;
}

export interface FunctionDefinition {
  type: 'function';
  params: string[];
  body: Token[];
}

export type Definition = VariableDefinition | FunctionDefinition;

export interface DefinitionRecord {
  name: string;
  definition: Definition;
}
