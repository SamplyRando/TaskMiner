/** Navigation state shown once on the page of a project that was just filled. */
export type ProjectCreatedState = {
  created: {
    isNew: boolean;
    milestones: number;
    tasks: number;
    warnings: string[];
  };
};
