import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { parseExpression } from './services/parser';
import { EditorState, Token, Definition, DefinitionRecord, FunctionDefinition } from './types';
import ExpressionEditor from './components/ExpressionEditor';

const App: React.FC = () => {
  const [editors, setEditors] = useState<EditorState[]>([
    { id: crypto.randomUUID(), tokens: parseExpression('f(x): x*x') },
    { id: crypto.randomUUID(), tokens: parseExpression('a: f(5)') },
    { id: crypto.randomUUID(), tokens: parseExpression('a + 10 =') },
  ]);

  const [definitions, setDefinitions] = useState<Record<string, DefinitionRecord | null>>({});
  const [nextFocusId, setNextFocusId] = useState<string | null>(null);
  
  // --- Drag and Drop State ---
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const dragOverItem = useRef<number | null>(null);


  const handleTokensChange = useCallback((id: string, newTokens: Token[]) => {
    setEditors(prevEditors =>
      prevEditors.map(editor =>
        editor.id === id ? { ...editor, tokens: newTokens } : editor
      )
    );
  }, []);

  const handleDefinitionChange = useCallback((id: string, definition: DefinitionRecord | null) => {
    setDefinitions(prev => ({ ...prev, [id]: definition }));
  }, []);

  const handleAddEditorAfter = (index: number) => {
    const newId = crypto.randomUUID();
    const newEditors = [...editors];
    newEditors.splice(index + 1, 0, { id: newId, tokens: [] });
    setEditors(newEditors);
    setNextFocusId(newId);
  };

  const handleDeleteEditor = (id: string, index: number) => {
      if (editors.length <= 1) return; // Don't delete the last editor
      const newEditors = editors.filter(e => e.id !== id);
      setEditors(newEditors);
      const focusIndex = Math.max(0, index - 1);
      setNextFocusId(newEditors[focusIndex]?.id);
  };

  useEffect(() => {
    if (nextFocusId) {
        setNextFocusId(null);
    }
  }, [nextFocusId]);
  
  // --- Drag and Drop Handlers ---
  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragEnter = (index: number) => {
    dragOverItem.current = index;
  };
  
  const handleDragEnd = () => {
      if (draggedIndex === null || dragOverItem.current === null) return;
      if (draggedIndex === dragOverItem.current) {
          setDraggedIndex(null);
          dragOverItem.current = null;
          return;
      }

      const newEditors = [...editors];
      const [draggedItem] = newEditors.splice(draggedIndex, 1);
      newEditors.splice(dragOverItem.current, 0, draggedItem);
      setEditors(newEditors);
      
      setDraggedIndex(null);
      dragOverItem.current = null;
  };

  const scopes = useMemo(() => {
    const cumulativeVariables: Record<string, number> = {};
    const cumulativeFunctions: Record<string, FunctionDefinition> = {};
    const editorScopes: { variables: Record<string, number>, functions: Record<string, FunctionDefinition> }[] = [];
    
    for (const editor of editors) {
      editorScopes.push({ variables: { ...cumulativeVariables }, functions: { ...cumulativeFunctions } });

      const definitionRecord = definitions[editor.id];
      if (definitionRecord) {
        if (definitionRecord.definition.type === 'variable') {
          cumulativeVariables[definitionRecord.name] = definitionRecord.definition.value;
        } else if (definitionRecord.definition.type === 'function') {
          cumulativeFunctions[definitionRecord.name] = definitionRecord.definition;
        }
      }
    }
    return editorScopes;
  }, [editors, definitions]);

  const notebookPaperStyle: React.CSSProperties = {
      background: `linear-gradient(to bottom, transparent 2.9em, #e0e0e0 1px)`,
      backgroundSize: '100% 3em',
      position: 'relative',
  };

  const redLineStyle: React.CSSProperties = {
      position: 'absolute',
      top: 0,
      left: '40px',
      bottom: 0,
      width: '1px',
      backgroundColor: 'rgba(255, 0, 0, 0.4)',
  };

  return (
    <div className="bg-neutral-100 text-black min-h-screen font-mono">
        <div className="w-full max-w-5xl mx-auto flex flex-col items-center pt-8 pb-32">
            <header className="text-center mb-12 px-4">
                <h1 className="text-4xl md:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-600 to-pink-600">
                    Interactive Math Notebook
                </h1>
                <p className="text-gray-600 mt-2">
                    Drag to reorder. Press Enter to add a new line. Backspace on an empty line to delete.
                </p>
            </header>

            <main className="w-full relative py-2" style={notebookPaperStyle}>
                <div style={redLineStyle}></div>
                <div className="pl-[50px]">
                    {editors.map((editor, index) => (
                        <ExpressionEditor
                            key={editor.id}
                            id={editor.id}
                            index={index}
                            initialTokens={editor.tokens}
                            scope={scopes[index]}
                            onTokensChange={handleTokensChange}
                            onDefinitionChange={handleDefinitionChange}
                            onAddEditorAfter={handleAddEditorAfter}
                            onDeleteEditor={handleDeleteEditor}
                            autoFocus={editor.id === nextFocusId}
                            onDragStart={handleDragStart}
                            onDragEnter={handleDragEnter}
                            onDragEnd={handleDragEnd}
                            isDragging={draggedIndex === index}
                        />
                    ))}
                </div>
            </main>
        </div>
    </div>
  );
};

export default App;