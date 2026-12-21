// Load the router before its circular load-client dependency in Bun's HMR runtime.
import '../node_modules/@tanstack/router-core/dist/esm/router.js'
import './main'
