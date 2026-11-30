import { useEffect } from "react";
import { useApp } from "../../hooks/gateway";
import { ShowcaseTemplate } from "./showcase";

export function DiscoverPage() {
  const { name } = useApp();

  useEffect(() => {
    const title = document.title;
    document.title = `发现 · ${name}`;
    return () => {
      document.title = title;
    };
  }, [name]);

  return <ShowcaseTemplate embedded />;
}
