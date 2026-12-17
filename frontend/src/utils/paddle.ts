interface PaddleInstance {
  Environment: {
    set: (env: 'sandbox' | 'production') => void;
  };
  Initialize: (options: {
    token: string;
    checkout?: {
      settings?: {
        displayMode?: 'overlay' | 'inline';
        theme?: 'light' | 'dark';
        successUrl?: string;
      };
    };
  }) => void;
  Checkout: {
    open: (options: {
      transactionId: string;
      customer?: { email?: string };
      settings?: {
        displayMode?: 'overlay';
        theme?: 'light';
        successUrl?: string;
      };
    }) => void;
  };
}

declare global {
  interface Window {
    Paddle?: PaddleInstance;
  }
}

let paddleInitPromise: Promise<PaddleInstance> | null = null;

export function getPaddle(): Promise<PaddleInstance> {
  const clientToken = import.meta.env.VITE_PADDLE_CLIENT_TOKEN as string | undefined;
  const env = ((import.meta.env.VITE_PADDLE_ENVIRONMENT as string | undefined) || 'sandbox').toLowerCase();

  if (!clientToken) {
    return Promise.reject(new Error('Paddle client-side token (VITE_PADDLE_CLIENT_TOKEN) is not configured.'));
  }

  if (paddleInitPromise) {
    return paddleInitPromise;
  }

  paddleInitPromise = new Promise<PaddleInstance>((resolve, reject) => {
    const boot = () => {
      if (!window.Paddle) {
        paddleInitPromise = null;
        reject(new Error('Paddle.js failed to initialize.'));
        return;
      }

      if (env === 'sandbox') {
        window.Paddle.Environment.set('sandbox');
      }

      window.Paddle.Initialize({
        token: clientToken,
        checkout: {
          settings: {
            displayMode: 'overlay',
            theme: 'light',
            successUrl: `${window.location.origin}/billing?checkout=success`,
          },
        },
      });

      resolve(window.Paddle);
    };

    if (window.Paddle) {
      boot();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
    script.async = true;
    script.onload = boot;
    script.onerror = () => {
      paddleInitPromise = null;
      reject(new Error('Unable to load Paddle.js script.'));
    };
    document.head.appendChild(script);
  });

  return paddleInitPromise;
}