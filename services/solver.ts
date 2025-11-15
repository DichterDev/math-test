import { Token, TokenType } from '../types';

type AstNode = 
    | { type: 'number'; value: number }
    | { type: 'variable'; name: string }
    | { type: 'negation'; child: AstNode }
    | { type: 'binaryOp'; op: string; left: AstNode; right: AstNode };

type EquationAst = {
    left: AstNode;
    right: AstNode;
};

// --- Parser for Solver ---
let tokens: Token[] = [];
let position = 0;

function peek(): Token | null {
    return position < tokens.length ? tokens[position] : null;
}

function consume(): Token {
    if (position >= tokens.length) throw new Error("Unexpected end of expression.");
    return tokens[position++];
}

function parseExpressionSide(): AstNode {
    let node = parseMultiplicationDivision();
    while (peek()?.value === '+' || peek()?.value === '-') {
        const op = consume().value;
        const right = parseMultiplicationDivision();
        node = { type: 'binaryOp', op, left: node, right };
    }
    return node;
}

function parseMultiplicationDivision(): AstNode {
    let node = parseExponents();
    while (peek()?.value === '*' || peek()?.value === '/') {
        const op = consume().value;
        const right = parseExponents();
        node = { type: 'binaryOp', op, left: node, right };
    }
    return node;
}

function parseExponents(): AstNode {
    let node = parseUnary();
    if (peek()?.value === '^') {
        const op = consume().value;
        const right = parseExponents();
        node = { type: 'binaryOp', op, left: node, right };
    }
    return node;
}

function parseUnary(): AstNode {
    if (peek()?.value === '-') {
        consume();
        const child = parseUnary();
        return { type: 'negation', child };
    }
    return parsePrimary();
}

function parsePrimary(): AstNode {
    const token = consume();
    if (!token) throw new Error("Unexpected end of expression.");

    if (token.type === TokenType.NUMBER) {
        return { type: 'number', value: parseFloat(token.value) };
    }
    if (token.type === TokenType.VARIABLE) {
        return { type: 'variable', name: token.value };
    }
    if (token.value === '(') {
        const node = parseExpressionSide();
        const closingParen = consume();
        if (closingParen?.value !== ')') {
            throw new Error("Expected ')'");
        }
        return node;
    }
    throw new Error(`Unexpected token: ${token.value}`);
}

function parseEquation(equationTokens: Token[]): EquationAst {
    const equalsIndex = equationTokens.findIndex(t => t.type === TokenType.EQUALS || t.type === TokenType.DEFINITION_EQUALS);
    if (equalsIndex === -1) {
        throw new Error("Not a valid equation (missing '=' or '≡')");
    }

    const leftTokens = equationTokens.slice(0, equalsIndex);
    const rightTokens = equationTokens.slice(equalsIndex + 1);
    
    tokens = leftTokens;
    position = 0;
    const leftAst = parseExpressionSide();
    if (position < tokens.length) throw new Error(`Unexpected token on left side: ${peek()?.value}`);

    tokens = rightTokens;
    position = 0;
    const rightAst = parseExpressionSide();
    if (position < tokens.length) throw new Error(`Unexpected token on right side: ${peek()?.value}`);

    return { left: leftAst, right: rightAst };
}

// --- Symbolic Solver ---

function containsVariable(node: AstNode, varName: string): boolean {
    switch(node.type) {
        case 'variable': return node.name === varName;
        case 'binaryOp': return containsVariable(node.left, varName) || containsVariable(node.right, varName);
        case 'negation': return containsVariable(node.child, varName);
        default: return false;
    }
}

function solve(equation: EquationAst, varName: string): EquationAst {
    let { left, right } = equation;

    if (!containsVariable(left, varName) && !containsVariable(right, varName)) {
        // Variable not in equation, just return as is.
        return equation;
    }

    // Ensure the side with the variable is on the left
    if (containsVariable(right, varName)) {
        [left, right] = [right, left];
    }
    
    while (left.type !== 'variable' || left.name !== varName) {
        if (left.type === 'binaryOp') {
            const { op, left: opLeft, right: opRight } = left;
            if (containsVariable(opLeft, varName)) {
                 // The variable is in the left part of the operation (e.g., x * 2)
                 const inverseOp = { '+': '-', '-': '+', '*': '/', '/': '*' }[op];
                 if (!inverseOp) throw new Error(`Unsupported operation for solving: ${op}`);
                 right = { type: 'binaryOp', op: inverseOp, left: right, right: opRight };
                 left = opLeft;
            } else if (containsVariable(opRight, varName)) {
                // The variable is in the right part of the operation (e.g., 2 * x)
                 if (op === '+' || op === '*') { // Commutative operations
                    const inverseOp = { '+': '-', '*': '/' }[op];
                    if (!inverseOp) throw new Error(`Unsupported operation for solving: ${op}`);
                    right = { type: 'binaryOp', op: inverseOp, left: right, right: opLeft };
                    left = opRight;
                 } else if (op === '-') { // e.g. 5 - x
                    right = { type: 'binaryOp', op: '-', left: opLeft, right: right }; // right becomes 5 - y
                    left = { type: 'negation', child: opRight }; // left becomes -x
                 } else if (op === '/') { // e.g. 5 / x
                    throw new Error("Solving for a variable in the denominator is not yet supported.");
                 } else {
                    throw new Error(`Unsupported operation for solving: ${op}`);
                 }
            } else {
                 throw new Error("Cannot isolate the variable further.");
            }
        } else if (left.type === 'negation') {
            right = { type: 'negation', child: right };
            left = left.child;
        }
        else {
            throw new Error("Failed to simplify the equation.");
        }
    }

    return { left, right };
}

// --- AST to Tokens Converter ---
function astToTokens(node: AstNode, parentOp: string | null = null): Token[] {
    const createToken = (value: string, type: TokenType): Token => ({ id: crypto.randomUUID(), value, type });

    switch(node.type) {
        case 'number': return [createToken(node.value.toString(), TokenType.NUMBER)];
        case 'variable': return [createToken(node.name, TokenType.VARIABLE)];
        case 'negation':
            // Add parens if the child is a binary op e.g. -(a+b)
            if (node.child.type === 'binaryOp') {
                 return [
                    createToken('-', TokenType.OPERATOR),
                    createToken('(', TokenType.PARENTHESIS),
                    ...astToTokens(node.child),
                    createToken(')', TokenType.PARENTHESIS)
                 ];
            }
            return [createToken('-', TokenType.OPERATOR), ...astToTokens(node.child)];
        case 'binaryOp':
            const precedence = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3 };
            const opPrecedence = precedence[node.op as keyof typeof precedence] || 0;
            const parentPrecedence = (parentOp && precedence[parentOp as keyof typeof precedence]) || 0;
            
            const tokens = [
                ...astToTokens(node.left, node.op),
                createToken(node.op, TokenType.OPERATOR),
                ...astToTokens(node.right, node.op)
            ];

            // Add parens if current op has lower precedence than parent, e.g., (a+b)*c
            if (opPrecedence < parentPrecedence) {
                return [createToken('(', TokenType.PARENTHESIS), ...tokens, createToken(')', TokenType.PARENTHESIS)];
            }
            return tokens;
    }
}

export const solveEquationFor = (equationTokens: Token[], varName: string): Token[] => {
    const ast = parseEquation(equationTokens);
    const solvedAst = solve(ast, varName);

    const leftTokens = astToTokens(solvedAst.left);
    const rightTokens = astToTokens(solvedAst.right);

    const equalsToken = equationTokens.find(t => t.type === TokenType.EQUALS || t.type === TokenType.DEFINITION_EQUALS)
        || { id: crypto.randomUUID(), value: '=', type: TokenType.EQUALS }; // Fallback

    return [
        ...leftTokens,
        equalsToken,
        ...rightTokens
    ];
};