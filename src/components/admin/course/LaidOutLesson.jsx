import { useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';

/** Shows the lesson as students see it. The words can be edited in place; the layout stays. */
export default function LaidOutLesson({ value, onChange }) {
  const box = useRef(null);
  const written = useRef(null);

  // Write the HTML only when it did not come from typing here, so the cursor stays put.
  useEffect(() => {
    if (value === written.current) return;
    box.current.innerHTML = DOMPurify.sanitize(value || '');
    written.current = value;
  }, [value]);

  const changed = () => {
    written.current = box.current.innerHTML;
    onChange(written.current);
  };

  return (
    <div>
      <p className="mb-2 text-gray-600">Click any text to change the wording. The layout stays as it is.</p>
      <div
        ref={box} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Lesson content"
        onInput={changed}
        onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }}
        onDrop={(e) => e.preventDefault()}
        className="max-h-[32rem] overflow-y-auto rounded-md border border-gray-300 p-4 focus:border-wine-600 focus:outline-none"
      />
    </div>
  );
}
