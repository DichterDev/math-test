import React, { useState, useEffect, useRef, useMemo } from 'react';
import { parseExpression } from '../services/parser';
import { Token, TokenType, RenderNode, FunctionDefinition, DefinitionRecord } from '../types';
import { evaluateExpression } from '../services/evaluator';
import { solveEquationFor } from '../services/solver';

const TokenDisplay = ({ token, isSuperscript = false, onClick }: { token: Token, isSuperscript?: boolean, onClick?: () => void }) => {
  let tokenColorClass = '';
  switch (token.type) {
    case TokenType.NUMBER: tokenColorClass = 'text-blue-600'; break;
    case TokenType.OPERATOR: tokenColorClass = 'text-red-500'; break;
    case TokenType.VARIABLE: tokenColorClass = 'text-green-700'; break;
    case TokenType.PARENTHESIS: tokenColorClass = 'text-orange-500'; break;
    case TokenType.EQUALS: tokenColorClass = 'text-red-500'; break;
    case TokenType.DEFINITION_EQUALS: tokenColorClass = 'text-purple-700 font-bold'; break;
    case TokenType.DEFINITION_COLON: tokenColorClass = 'text-purple-700 font-bold'; break;
    case TokenType.ARROW: tokenColorClass = 'text-orange-600 font-bold'; break;
    case TokenType.COMMA: tokenColorClass = 'text-orange-500'; break;
    default: tokenColorClass = 'text-gray-700';
  }
  
  const fontSizeClass = isSuperscript ? 'text-xl' : 'text-2xl';

  return (
    <span onClick={onClick} className={`cursor-pointer px-0.5 rounded-sm hover:bg-gray-200 transition-colors ${tokenColorClass} ${fontSizeClass}`}>
      {token.value}
    </span>
  );
};

const Cursor = ({ isSuperscript = false }: { isSuperscript?: boolean }) => {
    const heightClass = isSuperscript ? 'h-5' : 'h-7';
    return <span className={`inline-block w-0.5 ${heightClass} bg-purple-500 animate-pulse mx-px`}></span>;
}

const buildRenderNodes = (tokens: Token[]): RenderNode[] => {
    const buildSide = (sideTokens: Token[], indexOffset: number): RenderNode[] => {
        if (!sideTokens.length) return [];
        
        const groupedItems: (RenderNode | {type: 'token', token: Token, originalIndex: number})[] = [];
        let i = 0;
        while (i < sideTokens.length) {
            const token = sideTokens[i];
            const originalIndex = indexOffset + i;

            if (token.value === '(') {
                let balance = 1;
                let endIndex = -1;
                for (let j = i + 1; j < sideTokens.length; j++) {
                    if (sideTokens[j].value === '(') balance++;
                    if (sideTokens[j].value === ')') balance--;
                    if (balance === 0) {
                        endIndex = j;
                        break;
                    }
                }

                if (endIndex !== -1) {
                    const subTokens = sideTokens.slice(i + 1, endIndex);
                    groupedItems.push({
                        type: 'group',
                        id: crypto.randomUUID(),
                        children: buildSide(subTokens, indexOffset + i + 1),
                        openParen: token,
                        closeParen: sideTokens[endIndex],
                        openParenIndex: originalIndex,
                        closeParenIndex: indexOffset + endIndex,
                    });
                    i = endIndex + 1;
                } else {
                    groupedItems.push({ type: 'token', token, originalIndex });
                    i++;
                }
            } else {
                groupedItems.push({ type: 'token', token, originalIndex });
                i++;
            }
        }

        let nodes: RenderNode[] = groupedItems;
        let exponentNodes: RenderNode[] = [];
        for (let j = nodes.length - 1; j >= 0; j--) {
            const currentNode = nodes[j];
            if (currentNode.type === 'token' && currentNode.token.value === '^') {
                const power = exponentNodes.shift();
                const base = nodes[j - 1];
                 if (power && base) {
                    exponentNodes.unshift({ type: 'exponent', id: crypto.randomUUID(), base: [base], power: [power] });
                    j--; 
                } else {
                    if (power) exponentNodes.unshift(power);
                    exponentNodes.unshift(currentNode);
                }
            } else {
                exponentNodes.unshift(currentNode);
            }
        }
        nodes = exponentNodes;
        let fractionNodes: RenderNode[] = [];
        for (let k = 0; k < nodes.length; k++) {
            const currentNode = nodes[k];
            if (currentNode.type === 'token' && currentNode.token.value === '/') {
                const numerator = fractionNodes.pop();
                const denominator = nodes[k + 1];
                if (numerator && denominator) {
                    fractionNodes.push({ type: 'fraction', id: crypto.randomUUID(), numerator: [numerator], denominator: [denominator] });
                    k++; 
                } else {
                    if(numerator) fractionNodes.push(numerator);
                    fractionNodes.push(currentNode);
                }
            } else {
                fractionNodes.push(currentNode);
            }
        }
        return fractionNodes;
    };
    
    const standardEqualsCount = tokens.filter(t => t.type === TokenType.EQUALS).length;
    const definitionEqualsCount = tokens.filter(t => t.type === TokenType.DEFINITION_EQUALS).length;
    const totalEqualsCount = standardEqualsCount + definitionEqualsCount;

    const isTrailingEquals = standardEqualsCount === 1 && totalEqualsCount === 1 && tokens.length > 0 && tokens[tokens.length - 1].type === TokenType.EQUALS;

    if (totalEqualsCount > 0 && !isTrailingEquals) {
        const eqIndex = tokens.findIndex(t => t.type === TokenType.EQUALS || t.type === TokenType.DEFINITION_EQUALS);
        const leftSide = buildSide(tokens.slice(0, eqIndex), 0);
        const rightSide = buildSide(tokens.slice(eqIndex + 1), eqIndex + 1);
        return [...leftSide, { type: 'token', token: tokens[eqIndex], originalIndex: eqIndex }, ...rightSide];
    }
    
    return buildSide(tokens, 0);
};

interface ExpressionEditorProps {
  id: string;
  index: number;
  initialTokens: Token[];
  scope: {
    variables: Record<string, number>;
    functions: Record<string, FunctionDefinition>;
  };
  onTokensChange: (id: string, newTokens: Token[]) => void;
  onDefinitionChange: (id: string, definition: DefinitionRecord | null) => void;
  onAddEditorAfter: (index: number) => void;
  onDeleteEditor: (id: string, index: number) => void;
  autoFocus?: boolean;
  onDragStart: (index: number) => void;
  onDragEnter: (index: number) => void;
  onDragEnd: () => void;
  isDragging: boolean;
}

const ExpressionEditor: React.FC<ExpressionEditorProps> = ({ 
    id, index, initialTokens, scope, 
    onTokensChange, onDefinitionChange, onAddEditorAfter, onDeleteEditor,
    autoFocus = false, onDragStart, onDragEnter, onDragEnd, isDragging
}) => {
  const [tokens, setTokens] = useState<Token[]>(initialTokens);
  const [variableValues, setVariableValues] = useState<{ [key: string]: string }>({});
  const [cursorIndex, setCursorIndex] = useState(initialTokens.length);
  const [isFocused, setIsFocused] = useState(false);
  const [autoResult, setAutoResult] = useState<string | null>(null);
  const [definitionResult, setDefinitionResult] = useState<string | null>(null);
  const [inlineSolveResult, setInlineSolveResult] = useState<Token[] | null>(null);
  const [inlineSolveError, setInlineSolveError] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
      onTokensChange(id, tokens);
  }, [id, tokens, onTokensChange]);
  
  useEffect(() => {
      if (autoFocus) {
          editorRef.current?.focus();
          setCursorIndex(tokens.length);
      }
  }, [autoFocus, tokens.length]);
  
  const mode = useMemo(() => {
    const hasTrailingEquals = tokens.length > 0 && tokens[tokens.length - 1].type === TokenType.EQUALS;
    const standardEqCount = tokens.filter(t => t.type === TokenType.EQUALS).length;
    const definitionEqCount = tokens.filter(t => t.type === TokenType.DEFINITION_EQUALS).length;
    const totalEqCount = standardEqCount + definitionEqCount;
    if (hasTrailingEquals && standardEqCount === 1 && totalEqCount === 1) { return { type: 'auto_evaluate' as const }; }
    
    const firstToken = tokens[0];
    if (firstToken?.type === TokenType.VARIABLE && tokens[1]?.value === '(') {
      const closingParenIndex = tokens.findIndex((t, i) => i > 1 && t.value === ')');
      if (closingParenIndex !== -1 && tokens[closingParenIndex + 1]?.type === TokenType.DEFINITION_COLON) {
        const paramTokens = tokens.slice(2, closingParenIndex);
        if (paramTokens.every((t, i) => i % 2 === 0 ? t.type === TokenType.VARIABLE : t.type === TokenType.COMMA)) {
            const params = paramTokens.filter(t => t.type === TokenType.VARIABLE).map(t => t.value);
            const bodyTokens = tokens.slice(closingParenIndex + 2);
            return { type: 'function_definition' as const, name: firstToken.value, params, body: bodyTokens };
        }
      }
    }

    const colonIndex = tokens.findIndex(t => t.type === TokenType.DEFINITION_COLON);
    if (colonIndex > 0) {
      const defTokens = tokens.slice(0, colonIndex);
      const exprTokens = tokens.slice(colonIndex + 1);
      let varName: string | null = null;
      if (defTokens.length === 1 && defTokens[0].type === TokenType.VARIABLE) {
        varName = defTokens[0].value;
      } else if (defTokens.length === 3 && defTokens[0].value === '(' && defTokens[1].type === TokenType.VARIABLE && defTokens[2].value === ')') {
        varName = defTokens[1].value;
      }
      if (varName) {
        return { type: 'variable_definition' as const, name: varName, body: exprTokens };
      }
    }

    if (tokens.length >= 2) {
      const lastToken = tokens[tokens.length - 1];
      const secondLastToken = tokens[tokens.length - 2];
      if ( secondLastToken.type === TokenType.ARROW && lastToken.type === TokenType.VARIABLE ) {
        return { type: 'inline_solve' as const, variable: lastToken.value, equationTokens: tokens.slice(0, tokens.length - 2) };
      }
    }
    
    if (totalEqCount > 0) { return { type: 'equation' as const }; } 
    return { type: 'expression' as const };
  }, [tokens]);

  const allVarsInTokens = useMemo(() => {
    let bodyTokens: Token[] = tokens;
    if (mode.type === 'function_definition') {
        bodyTokens = mode.body;
    } else if (mode.type === 'variable_definition') {
        bodyTokens = mode.body;
    }
    const vars = new Set<string>();
    bodyTokens.forEach(token => {
      if (token.type === TokenType.VARIABLE) {
        vars.add(token.value);
      }
    });
    return Array.from(vars);
  }, [tokens, mode]);

  const freeVariables = useMemo(() => {
    const definedHere = new Set<string>();
    if (mode.type === 'function_definition') {
        definedHere.add(mode.name);
        mode.params.forEach(p => definedHere.add(p));
    } else if (mode.type === 'variable_definition') {
        definedHere.add(mode.name);
    }

    return allVarsInTokens.filter(v => {
        if (definedHere.has(v)) return false;
        if (scope.variables[v] !== undefined) return false;
        if (scope.functions[v] !== undefined) return false;
        return true;
    }).sort();
  }, [allVarsInTokens, scope, mode]);
  
  const numericVariableValues = useMemo(() => {
    const numericVars: { [key: string]: number } = {};
    const allManualVarKeys = new Set(Object.keys(variableValues).concat(freeVariables));
    for (const key of allManualVarKeys) {
      const val = parseFloat(variableValues[key]);
      numericVars[key] = isNaN(val) ? 0 : val;
    }
    return numericVars;
  }, [variableValues, freeVariables]);
  
  const definitionAnalysis = useMemo(() => {
    if (mode.type !== 'variable_definition') return { result: null, error: null };
    const { name, body } = mode;
    if (body.length === 0) return { result: null, error: null };
    const evaluationScope = { ...scope.variables, ...numericVariableValues };
    delete evaluationScope[name];
    try {
      const evalResult = evaluateExpression(body, evaluationScope, scope.functions);
      if (isNaN(evalResult) || !isFinite(evalResult)) throw new Error("Result is not a valid number.");
      return { result: evalResult, error: null };
    } catch (error: any) {
      return { result: null, error: error.message || 'Error' };
    }
  }, [mode, numericVariableValues, scope]);

  useEffect(() => {
    if (mode.type === 'variable_definition') {
      if (definitionAnalysis.error) {
        setDefinitionResult(definitionAnalysis.error);
        onDefinitionChange(id, null);
      } else if (definitionAnalysis.result !== null) {
        setDefinitionResult(null); // Silent success
        onDefinitionChange(id, { name: mode.name, definition: { type: 'variable', value: definitionAnalysis.result } });
      } else {
         setDefinitionResult(null);
         onDefinitionChange(id, null);
      }
    } else if (mode.type === 'function_definition') {
        setDefinitionResult(null); 
        onDefinitionChange(id, { name: mode.name, definition: { type: 'function', params: mode.params, body: mode.body } });
    } else {
      setDefinitionResult(null);
      onDefinitionChange(id, null);
    }
  }, [id, mode, definitionAnalysis, onDefinitionChange]);

  useEffect(() => {
    if (mode.type === 'auto_evaluate') {
      const expressionTokens = tokens.slice(0, tokens.length - 1);
      if (expressionTokens.length === 0) { setAutoResult(null); return; }
      try {
        const evalResult = evaluateExpression(expressionTokens, { ...scope.variables, ...numericVariableValues }, scope.functions);
        if (isNaN(evalResult) || !isFinite(evalResult)) { setAutoResult('?'); } 
        else { setAutoResult(Number(evalResult.toFixed(10)).toString()); }
      } catch (error: any) { setAutoResult('Error'); }
    } else { setAutoResult(null); }
  }, [tokens, mode, numericVariableValues, scope]);

  useEffect(() => {
    if (mode.type === 'inline_solve') {
        try {
            if(mode.equationTokens.length === 0) throw new Error("Cannot solve an empty equation.");
            const resultTokens = solveEquationFor(mode.equationTokens, mode.variable);
            setInlineSolveResult(resultTokens); setInlineSolveError(null);
        } catch (error: any) {
            setInlineSolveResult(null); setInlineSolveError(`Error: ${error.message}`);
        }
    } else { setInlineSolveResult(null); setInlineSolveError(null); }
  }, [mode]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        onAddEditorAfter(index);
        return;
    }
    if (e.key === 'Backspace' && tokens.length === 0) {
        e.preventDefault();
        onDeleteEditor(id, index);
        return;
    }
    
    e.preventDefault();
    let newTokens = [...tokens];
    let newCursorIndex = cursorIndex;
    if (e.key === 'ArrowLeft') { setCursorIndex(Math.max(0, cursorIndex - 1)); return; }
    if (e.key === 'ArrowRight') { setCursorIndex(Math.min(tokens.length, cursorIndex + 1)); return; }
    if (e.key === 'Home') { setCursorIndex(0); return; }
    if (e.key === 'End') { setCursorIndex(tokens.length); return; }
    if (e.key === 'Backspace') {
        if (cursorIndex > 0) { newTokens.splice(cursorIndex - 1, 1); newCursorIndex = cursorIndex - 1; }
    } else if (e.key === 'Delete') {
        if (cursorIndex < tokens.length) { newTokens.splice(cursorIndex, 1); }
    } else if (e.key.length === 1) {
        const char = e.key;
        const prevToken = newTokens[cursorIndex - 1];
        if (char === '>' && prevToken?.value === '-') {
            newTokens.splice(cursorIndex - 1, 1, { id: crypto.randomUUID(), value: '->', type: TokenType.ARROW });
        } else if (char === '=' && prevToken?.type === TokenType.EQUALS) {
            newTokens.splice(cursorIndex - 1, 1, { id: crypto.randomUUID(), value: '≡', type: TokenType.DEFINITION_EQUALS });
        } else if ((/\d|\./.test(char)) && prevToken?.type === TokenType.NUMBER && (char !== '.' || !prevToken.value.includes('.'))) {
            newTokens.splice(cursorIndex - 1, 1, { ...prevToken, value: prevToken.value + char });
        } else if ("()=+-*/^:,".includes(char) || /[a-zA-Z]/.test(char) || /\d/.test(char)) {
            const effectiveIndex = mode.type === 'auto_evaluate' && cursorIndex >= tokens.length - 1 ? tokens.length - 1 : cursorIndex;
            const newToken = parseExpression(char)[0];
            if (newToken) { newTokens.splice(effectiveIndex, 0, newToken); newCursorIndex = effectiveIndex + 1; }
        }
    }
    setTokens(newTokens);
    setCursorIndex(newCursorIndex);
  };
  
  const handleVariableChange = (name: string, value: string) => { setVariableValues(prev => ({ ...prev, [name]: value })); };
  
  const renderNode = (node: RenderNode, isSuperscript = false, isInteractive: boolean): React.ReactElement | null => {
    const key = 'id' in node ? node.id : node.token.id;
    const maybeCursor = (index: number) => (isInteractive && isFocused && cursorIndex === index) ? <Cursor isSuperscript={isSuperscript} /> : null;
    switch (node.type) {
        case 'token': return ( <React.Fragment key={key}> {maybeCursor(node.originalIndex)} <TokenDisplay token={node.token} isSuperscript={isSuperscript} onClick={isInteractive ? () => setCursorIndex(node.originalIndex + 1) : undefined} /> </React.Fragment> );
        case 'group': return ( <span key={key} className="inline-flex items-center"> {maybeCursor(node.openParenIndex)} <TokenDisplay token={node.openParen} isSuperscript={isSuperscript} onClick={isInteractive ? () => setCursorIndex(node.openParenIndex + 1) : undefined} /> {node.children.map(child => renderNode(child, isSuperscript, isInteractive))} {maybeCursor(node.closeParenIndex)} <TokenDisplay token={node.closeParen} isSuperscript={isSuperscript} onClick={isInteractive ? () => setCursorIndex(node.closeParenIndex + 1) : undefined} /> </span> );
        case 'exponent': return ( <span key={key} className="inline-flex items-start leading-none"> {node.base.map(child => renderNode(child, isSuperscript, isInteractive))} <sup className="mt-[-0.5em] ml-[-0.2em]"><span className="flex items-center flex-wrap">{node.power.map(child => renderNode(child, true, isInteractive))}</span></sup> </span> );
        case 'fraction': return ( <div key={key} className="inline-flex flex-col items-center mx-1 align-middle"> <span className="pb-1 flex flex-wrap items-center">{node.numerator.map(child => renderNode(child, isSuperscript, isInteractive))}</span> <div className="border-t border-current w-full"></div> <span className="pt-1 flex flex-wrap items-center">{node.denominator.map(child => renderNode(child, isSuperscript, isInteractive))}</span> </div> );
    }
    return null;
  };

  const renderTokens = (tokensToRender: Token[], isInteractive: boolean) => {
      if (tokensToRender.length === 0 && !isInteractive) return null;
      const isAutoEvaluatingMode = mode.type === 'auto_evaluate';
      const tokensForTree = isAutoEvaluatingMode && isInteractive ? tokensToRender.slice(0, -1) : tokensToRender;
      const renderTree = buildRenderNodes(tokensForTree);
      const finalCursorIndex = isAutoEvaluatingMode && isInteractive ? tokensToRender.length - 1 : tokensToRender.length;
      return ( <> {renderTree.map(node => renderNode(node, false, isInteractive))} {isFocused && isInteractive && cursorIndex === finalCursorIndex && <Cursor />} {isInteractive && isAutoEvaluatingMode && <TokenDisplay token={tokens[tokens.length - 1]} onClick={() => setCursorIndex(tokens.length)} />} {isFocused && isInteractive && isAutoEvaluatingMode && cursorIndex === tokens.length && <Cursor />} </> )
  }

  return (
    <div className={`relative flex items-start group transition-opacity ${isDragging ? 'opacity-30' : 'opacity-100'}`}>
      <div 
        draggable
        onDragStart={() => onDragStart(index)}
        onDragEnter={() => onDragEnter(index)}
        onDragEnd={onDragEnd}
        onDragOver={(e) => e.preventDefault()}
        className="absolute -left-8 top-0 bottom-0 flex items-center justify-center w-8 cursor-grab opacity-0 group-hover:opacity-30 hover:!opacity-80 transition-opacity"
        aria-label="Drag to reorder expression"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 text-gray-500"><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/><circle cx="5" cy="5" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="19" r="1"/></svg>
      </div>

      <div className="w-full">
        <div 
            ref={editorRef} tabIndex={0} onFocus={() => setIsFocused(true)} onBlur={() => setIsFocused(false)} onClick={() => editorRef.current?.focus()} onKeyDown={handleKeyDown}
            className={`w-full min-h-[3em] py-1 flex items-center flex-wrap gap-x-1 outline-none rounded-sm transition-all ${isFocused ? 'bg-purple-100/50' : 'bg-transparent'}`} aria-label="Math expression editor"
        >
            <div className="flex items-center flex-wrap gap-x-1">
                { tokens.length > 0 ? renderTokens(tokens, true) : isFocused ? <Cursor /> : <span className="text-gray-400 text-xl select-none">...</span> }
                {mode.type === 'auto_evaluate' && autoResult !== null && ( <span className="text-2xl text-gray-500 ml-4 select-none"> {autoResult} </span> )}
                {mode.type === 'variable_definition' && definitionResult !== null && ( <div className="flex items-center ml-2"> <TokenDisplay token={{id: 'def-res-eq', value: '=', type: TokenType.EQUALS}} /> <span className={`text-2xl ml-2 select-none ${definitionResult.startsWith('Error') ? 'text-red-500' : 'text-blue-600'}`}> {definitionResult} </span> </div> )}
            </div>
            {mode.type === 'inline_solve' && (inlineSolveResult || inlineSolveError) && ( <div className="flex items-center ml-2 opacity-70"> <TokenDisplay token={{id: 'res-eq', value: '=', type: TokenType.EQUALS}} /> {inlineSolveError ? ( <span className="text-xl text-red-500 ml-2">{inlineSolveError}</span> ) : ( <div className="flex items-center flex-wrap gap-x-1 ml-2"> {renderTokens(inlineSolveResult!, false)} </div> )} </div> )}
        </div>
        
        {isFocused && freeVariables.length > 0 && (
            <div className="w-full pl-4 mt-2 mb-2">
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-2">
                    {freeVariables.map(v => ( <div key={v} className="flex items-center gap-2"> <label htmlFor={`var-${id}-${v}`} className="text-lg font-bold text-green-700">{v} =</label> <input id={`var-${id}-${v}`} type="number" value={variableValues[v] || ''} onChange={e => handleVariableChange(v, e.target.value)} placeholder="0" className="w-full bg-gray-200/50 p-1 rounded-md text-black focus:outline-none focus:ring-1 focus:ring-purple-500 text-sm" aria-label={`Value for variable ${v}`} /> </div> ))}
                </div>
            </div>
        )}
      </div>
    </div>
  );
}

export default ExpressionEditor;
