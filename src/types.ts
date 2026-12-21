export type RootTabParamList = {
  Home: undefined;
  Schedule: undefined;
  Album: undefined;
  Emergency: undefined;
  Settings: undefined;
};

export interface ScheduleItem {
  id: string;
  title: string;
  time: string;
  done: boolean;
}
