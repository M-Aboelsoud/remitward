import axios from 'axios';

interface LaravelErrorBody {
  message?: string;
  errors?: Record<string, string[]>;
}

export function getApiErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError<LaravelErrorBody>(error)) {
    const data = error.response?.data;
    if (data?.errors) {
      const firstField = Object.values(data.errors)[0];
      if (firstField && firstField.length > 0) {
        return firstField[0];
      }
    }
    if (data?.message) {
      return data.message;
    }
  }

  return fallback;
}