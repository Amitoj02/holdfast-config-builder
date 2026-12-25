import { useState } from "react";

import { Boundary } from "./Boundary";
import { Workspace } from "./Workspace";

export function App() {
  const [start, setStart] = useState(0);
  return (
    <Boundary>
      {/* A new key is a new editor, which opens the draft that the device keeps now, or the sample. */}
      <Workspace key={start} onStartAgain={() => setStart(start + 1)} />
    </Boundary>
  );
}
