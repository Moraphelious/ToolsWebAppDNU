import * as Icons from 'lucide-react';

export function DynamicIcon({ name, size = 20, className = '', style = {} }) {
  const IconComponent = Icons[name] || Icons.Wrench;
  return <IconComponent size={size} className={className} style={style} />;
}
