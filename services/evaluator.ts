import { Token, TokenType, FunctionDefinition } from '../types';

// Defines the structure of the Abstract Syntax Tree (AST) used for evaluation.
type AstNode = 
    | { type: 'number'; value: number }
    | { type: 'variable'; name: string }
    | { type: 'negation'; child: AstNode }
    | { type: 'binaryOp'; op: string; left: AstNode; right: AstNode }
    | { type: 'functionCall', name: string, args: AstNode[] };

// --- Recursive Descent Parser ---
// This parser correctly handles operator precedence and associativity.

let tokens: Token[] = [];
let position = 0;
let functions: { [key: string]: FunctionDefinition } = {};

function peek(): Token | null {
    return position < tokens.length ? tokens[position] : null;
}

function consume(): Token {
    if (position >= tokens.length) throw new Error("Unexpected end of expression.");
    return tokens[position++];
}

// Entry point for parsing
function parse(): AstNode {
    const result = parseAdditionSubtraction();
    // After parsing, if there are still tokens left, the expression is malformed (e.g., "5 4")
    if (peek() !== null) {
        throw new Error(`Unexpected token: ${peek()?.value}`);
    }
    return result;
}

// Lowest precedence: +, -
function parseAdditionSubtraction(): AstNode {
    let node = parseMultiplicationDivision();
    while (peek()?.value === '+' || peek()?.value === '-') {
        const op = consume().value;
        const right = parseMultiplicationDivision();
        node = { type: 'binaryOp', op, left: node, right };
    }
    return node;
}

// Medium precedence: *, /
function parseMultiplicationDivision(): AstNode {
    let node = parseExponents();
    while (peek()?.value === '*' || peek()?.value === '/') {
        const op = consume().value;
        const right = parseExponents();
        node = { type: 'binaryOp', op, left: node, right };
    }
    return node;
}

// High precedence: ^ (right-associative)
function parseExponents(): AstNode {
    let node = parseUnary();
    if (peek()?.value === '^') {
        const op = consume().value;
        // Recurse on parseExponents for right-associativity (e.g., a^b^c -> a^(b^c))
        const right = parseExponents(); 
        node = { type: 'binaryOp', op, left: node, right };
    }
    return node;
}

// Handles unary negation (e.g., -5)
function parseUnary(): AstNode {
    if (peek()?.value === '-') {
        consume();
        const child = parseUnary();
        return { type: 'negation', child };
    }
    return parsePrimary();
}

// Highest precedence: numbers, variables, functions, and expressions in parentheses
function parsePrimary(): AstNode {
    const nextToken = peek();
    if (!nextToken) throw new Error("Unexpected end of expression.");

    // Check for function call: variable followed by parenthesis
    if (nextToken.type === TokenType.VARIABLE && position + 1 < tokens.length && tokens[position + 1].value === '(') {
        const funcName = consume().value;
        consume(); // consume '('
        const args: AstNode[] = [];
        if (peek()?.value !== ')') {
            while (true) {
                args.push(parseAdditionSubtraction());
                const next = peek();
                if (next?.value === ')') break;
                if (next?.type !== TokenType.COMMA) throw new Error(`Expected ',' or ')' in arguments list.`);
                consume(); // consume ','
            }
        }
        consume(); // consume ')'
        return { type: 'functionCall', name: funcName, args };
    }
    
    const token = consume();

    if (token.type === TokenType.NUMBER) {
        return { type: 'number', value: parseFloat(token.value) };
    }
    if (token.type === TokenType.VARIABLE) {
        return { type: 'variable', name: token.value };
    }
    if (token.value === '(') {
        const node = parseAdditionSubtraction();
        const closingParen = consume();
        if (closingParen?.value !== ')') {
            throw new Error("Expected ')'");
        }
        return node;
    }
    throw new Error(`Unexpected token: ${token.value}`);
}

// --- AST Evaluator ---
// Recursively walks the AST to compute the final result.

function evaluateAst(node: AstNode, vars: { [key: string]: number }): number {
    switch (node.type) {
        case 'number':
            return node.value;
        case 'variable':
            if (vars[node.name] === undefined || isNaN(vars[node.name])) {
                throw new Error(`Variable '${node.name}' is not defined or is not a number.`);
            }
            return vars[node.name];
        case 'negation':
            return -evaluateAst(node.child, vars);
        case 'binaryOp':
            const left = evaluateAst(node.left, vars);
            const right = evaluateAst(node.right, vars);
            switch (node.op) {
                case '+': return left + right;
                case '-': return left - right;
                case '*': return left * right;
                case '/':
                    if (right === 0) throw new Error("Division by zero");
                    return left / right;
                case '^': return Math.pow(left, right);
                default: throw new Error(`Unknown operator: ${node.op}`);
            }
        case 'functionCall': {
            const builtInFunctions: { [key: string]: (args: number[]) => number } = {
                sin: (args) => {
                    if (args.length !== 1) throw new Error(`sin() expects 1 argument, got ${args.length}`);
                    return Math.sin(args[0]);
                },
                cos: (args) => {
                    if (args.length !== 1) throw new Error(`cos() expects 1 argument, got ${args.length}`);
                    return Math.cos(args[0]);
                },
                tan: (args) => {
                    if (args.length !== 1) throw new Error(`tan() expects 1 argument, got ${args.length}`);
                    return Math.tan(args[0]);
                },
            };

            if (builtInFunctions[node.name]) {
                const evaluatedArgs = node.args.map(arg => evaluateAst(arg, vars));
                return builtInFunctions[node.name](evaluatedArgs);
            }
            
            const funcDef = functions[node.name];
            if (!funcDef) throw new Error(`Function '${node.name}' is not defined.`);
            if (funcDef.params.length !== node.args.length) {
                throw new Error(`Function '${node.name}' expects ${funcDef.params.length} arguments, but got ${node.args.length}.`);
            }
            const evaluatedArgs = node.args.map(arg => evaluateAst(arg, vars));
            const functionScope = { ...vars };
            funcDef.params.forEach((paramName, index) => {
                functionScope[paramName] = evaluatedArgs[index];
            });
            // Recursively call the main exported function to re-parse and evaluate the function body
            return evaluateExpression(funcDef.body, functionScope, functions);
        }
    }
}

// --- Main Exported Function ---

export const evaluateExpression = (
    expressionTokens: Token[], 
    variableValues: { [key: string]: number },
    functionDefinitions: { [key: string]: FunctionDefinition }
): number => {
    if (expressionTokens.some(t => t.type === TokenType.DEFINITION_EQUALS)) {
        throw new Error("Cannot evaluate an expression containing a definition symbol (≡).");
    }

    tokens = expressionTokens;
    position = 0;
    functions = functionDefinitions;

    if (tokens.length === 0) return 0;
    
    const ast = parse();
    return evaluateAst(ast, variableValues);
}