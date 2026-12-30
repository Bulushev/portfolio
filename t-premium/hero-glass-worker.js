import { buildGlassField } from "./liquid-glass/sdf.js";

self.onmessage = ({ data: { key, args } }) => {
  try {
    const field = buildGlassField(args);
    // The upstream builder reuses its buffers; transfer a copy to preserve them.
    const data = field.data.slice();
    self.postMessage({ key, ...field, data, scale: args.scale }, [data.buffer]);
  } catch (error) {
    self.postMessage({ key, error: error.message });
  }
};
