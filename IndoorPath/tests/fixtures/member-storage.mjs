// The page-script harnesses supply their own in-memory uni adapter and seeded
// records. Account transitions and actual encryption are covered separately.
import {
  deviceStorage,
  selectPersonalStorage,
} from "../../src/services/personalStorage.js";
selectPersonalStorage(deviceStorage);

export const memberContext = {
  personalStorage: deviceStorage,
  usePageAccess: () => ({ value: true }),
  isMember: { value: true },
  isGuest: { value: false },
};
