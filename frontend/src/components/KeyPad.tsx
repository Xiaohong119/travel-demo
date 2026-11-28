// 自定义数字键盘（App感关键组件，参考鲨鱼记账记一笔页）
// 布局：4×4网格，完成键右下黄色跨两行
interface Props {
  value: string;
  onChange: (next: string) => void;
  onDone: () => void;
  disabled?: boolean;
}

export default function KeyPad({ value, onChange, onDone, disabled }: Props) {
  function press(k: string) {
    if (disabled) return;
    if (k === 'del') { onChange(value.slice(0, -1)); return; }
    if (k === 'clear') { onChange(''); return; }
    if (k === '.') {
      if (value.includes('.')) return;
      onChange((value || '0') + '.');
      return;
    }
    // 数字：小数位最多2位，总位数限制9位，防前导零
    const next = value + k;
    const [, dec] = next.split('.');
    if (next.replace('.', '').length > 9) return;
    if (dec && dec.length > 2) return;
    onChange(next.replace(/^0(\d)/, '$1'));
  }

  const keys: Array<{ k: string; label: string; cls?: string }> = [
    { k: '7', label: '7' }, { k: '8', label: '8' }, { k: '9', label: '9' }, { k: 'del', label: '⌫' },
    { k: '4', label: '4' }, { k: '5', label: '5' }, { k: '6', label: '6' }, { k: 'clear', label: 'C' },
    { k: '1', label: '1' }, { k: '2', label: '2' }, { k: '3', label: '3' }, { k: 'done', label: '完成', cls: 'key-done' },
    { k: '.', label: '.' }, { k: '0', label: '0' },
  ];

  return (
    <div className="keypad">
      {keys.map(({ k, label, cls }) => (
        <button
          key={k}
          className={`key ${cls || ''}`}
          disabled={disabled}
          onClick={() => (k === 'done' ? onDone() : press(k))}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
