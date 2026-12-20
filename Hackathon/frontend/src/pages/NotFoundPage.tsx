import { useEffect } from 'react';
import { Link } from 'react-router';
import { btn, Card } from '../components/ui';

export function NotFoundPage() {
  useEffect(() => {
    document.title = 'Fog Mode: page not found';
  }, []);
  return (
    <Card title="This page took a wrong turn" className="mx-auto mt-8 max-w-xl">
      <p className="text-muted">There's nothing here. Your trip links look like /trip/t_abc123.</p>
      <div className="mt-4 flex gap-3">
        <Link to="/" className={btn.primary}>
          Watch a trip
        </Link>
        <Link to="/backtest" className={btn.secondary}>
          See the backtest
        </Link>
      </div>
    </Card>
  );
}
