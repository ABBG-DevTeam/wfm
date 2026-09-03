import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

import { Button } from '@/components/ui/button';

/** 라이트/다크 토글. html의 .dark 클래스를 바꾸고 localStorage에 저장한다. */
export function ThemeToggle() {
  const { t } = useTranslation();
  const [dark, setDark] = useState(() =>
    document.documentElement.classList.contains('dark'),
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setDark((d) => !d)}
      aria-label={t('common.themeToggle')}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}
